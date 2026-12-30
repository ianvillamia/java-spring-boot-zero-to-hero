# 8.2 Performance: connection pools, thread pools, virtual threads

> Builds on: [8.1 Design patterns inside Spring](01-design-patterns-in-spring.md). You saw that `JdbcTemplate` and the `@Transactional` proxy borrow a database connection for you. This lesson shows where those connections come from, and which threads wait for them. It uses the plain-Java basics of [7.9 ExecutorService and thread pools](../07-java-concurrency/09-executorservice-and-thread-pools.md) and [7.11 Virtual threads in Java 21](../07-java-concurrency/11-virtual-threads.md), and Actuator metrics from [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md).

## 1. What it is

Start your Notes app and ask it one question:

```bash
curl -s localhost:8080/actuator/metrics/hikaricp.connections.max
```

```text
{"availableTags":[{"tag":"pool","values":["HikariPool-1"]}],"description":"Max connections","measurements":[{"statistic":"VALUE","value":10.0}],"name":"hikaricp.connections.max"}
```

Your app already keeps **10 database connections** open and shares them between all requests. That box of connections is a **connection pool**, and Spring Boot's default one is **HikariCP**. Requests also need a **thread** to run on, and Tomcat keeps a pool of those too. (If the curl returns 404, expose `metrics` as shown in section 4.)

This lesson explains both pools from the ground up, then how Java 21 **virtual threads** change the thread side. Only after that does it touch the settings.

## 2. Why it matters

When many users open the Notes app at once, every request needs a thread to run on and, for a moment, a database connection.

- **Too few connections:** requests line up for one. Pages get slow, and some fail with a timeout.
- **Too many connections:** the database itself gets overloaded. More connections don't make it faster.
- **All threads stuck waiting** on slow calls: new requests can't even start, while the CPU sits idle.

Knowing how the pools work lets you find the real **bottleneck** (the one narrow point that limits everything) instead of turning random knobs.

## 3. How it works

### 3.1 What opening a database connection really costs

In production the database is a separate server, such as PostgreSQL. A connection is an open network conversation with it, and opening one takes several round trips before your query even starts:

```text
 Notes app                                        PostgreSQL server
    │ ── 1. TCP handshake (SYN, SYN-ACK, ACK) ──────────►│
    │ ── 2. TLS handshake: agree on encryption keys ────►│
    │ ── 3. log in: user "notes" + password ────────────►│ checks the password
    │                                                    │ 4. starts a backend process
    │◄──────────────── 5. "ready for query" ─────────────│    with its own memory
    │ ── 6. SELECT * FROM note WHERE id = 1 ────────────►│
    │◄──────────────── 7. one row ───────────────────────│
```

Only steps 6 and 7 are your work. Steps 1 to 5 add delay on every new connection, and step 4 costs memory on the server for as long as the connection stays open.

### 3.2 Why a new connection per request breaks an app

Now imagine every request opens its own connection and closes it afterwards. Under load, two things go wrong:

```text
 200 requests arrive at once, each opening its own connection:

 request 1   ──► handshake + login ──► session 1   ┐
 request 2   ──► handshake + login ──► session 2   │ PostgreSQL allows
 ...                                               │ max_connections = 100
 request 100 ──► handshake + login ──► session 100 ┘ by default
 request 101 ──► handshake + login ──► FATAL: sorry, too many clients already
```

Every request pays steps 1 to 5 again, so it's slow. And the database runs out of sessions, so requests start failing. The fix is to open a few connections once and reuse them.

### 3.3 A connection pool: open once, borrow and return

**HikariCP** opens a fixed set of connections at startup and lends them out:

```text
                HikariCP pool: opened once, at startup
               ┌───────────────────────────────────────┐
 request A ───►│ [c1 busy] [c2 busy] [c3 free] [c4 ...] │───► PostgreSQL
 request B ───►│  up to 10 connections, kept open       │     (10 sessions, reused)
               └───────────────────────────────────────┘
 request K ───► waits in line until a connection comes back
                (gives up after connection-timeout: 30 seconds by default)
```

1. A `@Transactional` method starts, and Spring borrows a free connection. That takes microseconds.
2. Your queries run over it.
3. When the transaction ends, the connection goes **back to the pool**, still open.
4. If none is free, the request waits. After the **connection timeout** it fails with `SQLTransientConnectionException`.

### 3.4 A thread pool: Tomcat's worker threads

A **platform thread** is a classic Java thread backed by an operating system thread. It's fairly heavy, so Tomcat keeps a pool of up to **200 worker threads** and runs each request on one, start to finish:

```text
                   Tomcat: up to 200 worker threads
 GET /notes   ─►  [http-nio-8080-exec-1]  controller → service → repository
 GET /notes   ─►  [http-nio-8080-exec-2]  waiting for the database...    (blocked)
 POST /notes  ─►  [http-nio-8080-exec-3]  waiting for a free connection  (blocked)
 ...
 request 201  ─►  no free worker thread: waits in Tomcat's queue
```

**Blocking** means a thread stops and waits for something slow: a query, an HTTP call, a file. A blocked worker thread does nothing useful but still counts against the 200.

### 3.5 Virtual threads: waiting becomes cheap

A **virtual thread** looks like a normal `Thread` in your code, but the JVM manages it. It runs on a small set of **carrier threads**, roughly one per CPU core:

```text
 carrier threads (about one per CPU core)
 carrier-1: [vt-1 runs] → vt-1 waits for the DB, unmounts → [vt-7 runs] → [vt-1 again]
 carrier-2: [vt-2 runs] → [vt-3 runs] → [vt-9 runs] ...

 parked while they wait (a little memory each, no carrier):
 vt-1 (database)   vt-4 (database)   vt-5 (pool)   vt-6 (HTTP call)   ... thousands is fine
```

When a virtual thread blocks, the JVM **unmounts** it and frees the carrier for other work. When the answer arrives, it's mounted again and carries on. You keep writing simple, step-by-step code.

### 3.6 Where the line moves

Virtual threads remove the limit on how many requests can **wait**. They don't create database connections:

```text
 platform threads:  2,000 requests → [200 worker threads] → [10 connections] → DB
                                        the line forms here ▲
 virtual threads:   2,000 requests → [2,000 virtual threads] → [10 connections] → DB
                                                       the line forms here ▲
```

The queue moves from Tomcat to HikariCP. Virtual threads help most when requests wait on things that aren't the shared pool, such as calls to other services. A slow query stays slow.

The old 200-thread limit also acted as an accidental brake on whatever you call. With virtual threads, cap fragile partners yourself, for example with a `Semaphore` (lesson [7.11](../07-java-concurrency/11-virtual-threads.md)) or Spring Framework 7's `@ConcurrencyLimit`.

### 3.7 Only now: the settings

With the pictures in mind, each knob makes sense:

```yaml
spring:
  threads:
    virtual:
      enabled: true              # requests run on virtual threads, not Tomcat's pool
  datasource:
    hikari:
      maximum-pool-size: 10      # connections in the pool (the default)
      connection-timeout: 30000  # ms to wait for a free connection (the default)
server:
  tomcat:
    threads:
      max: 200                   # worker threads, used only when virtual threads are off
```

**Bigger pools aren't faster.** The database has limited CPU, disk and sessions. Five app instances with 50 connections each is 250 sessions, more than PostgreSQL's default 100.

**Hold connections for less time instead:**

- No slow calls (email, other services) inside a `@Transactional` method.
- Fix slow queries and N+1 problems (lesson [5.4](../05-data/04-n-plus-one-lazy-eager.md)).
- Turn off `spring.jpa.open-in-view`, so the connection goes back when the transaction ends, not after the response is written.

### 3.8 Two cautions with virtual threads

- **Pinning on Java 21.** A virtual thread that blocks inside a `synchronized` block can't unmount, so it holds its carrier. Java 24 fixed this. On Java 21, prefer `ReentrantLock` around blocking calls (lesson [7.4](../07-java-concurrency/04-synchronized-and-locks.md)).
- **`ThreadLocal` as a cache.** Every request gets a brand-new virtual thread, so a per-thread cache is rebuilt every time. Small per-request values are fine.

### 3.9 Measure before you tune

Actuator (lesson [6.4](../06-mid-level/04-logging-and-actuator.md)) already records the numbers you need:

- `hikaricp.connections.active`: connections borrowed right now.
- `hikaricp.connections.pending`: requests **waiting** for a connection. Often above zero means the pool is your bottleneck.
- `hikaricp.connections.usage`: how long connections are held.
- `http.server.requests`: request counts and timings per endpoint.

The loop: measure under load, fix the slowest part, measure again.

## 4. Notes app example

Your Part 3 Notes app still uses its in-memory H2 database. The pool and the threads work exactly the same way; lesson 8.3 swaps in a real PostgreSQL.

**Step 1: configure.** Put this in `src/main/resources/application.yml` and restart:

```yaml
spring:
  threads:
    virtual:
      enabled: true              # each request runs on its own virtual thread
  datasource:
    hikari:
      maximum-pool-size: 10      # the default; change only after measuring
      connection-timeout: 30000  # ms a request waits for a free connection
  jpa:
    open-in-view: false          # give the connection back when the transaction ends
management:
  endpoints:
    web:
      exposure:
        include: health, metrics
```

**Step 2: prove requests run on virtual threads.** Add one log line at the top of `getNotes` in `NoteController`, then call `curl -s localhost:8080/notes`:

```java
log.info("Handling on {}", Thread.currentThread());
```

```text
Handling on Thread[#45,http-nio-8080-exec-1,5,main]                               (enabled: false)
Handling on VirtualThread[#56,tomcat-handler-3]/runnable@ForkJoinPool-1-worker-1  (enabled: true)
```

The first line is a Tomcat worker thread. The second is a virtual thread, mounted on carrier `ForkJoinPool-1-worker-1`.

**Step 3: look at the pool under load.** Send 500 requests, 50 at a time, and read the metrics while they run:

```bash
seq 500 | xargs -P 50 -I{} curl -s -o /dev/null localhost:8080/notes &
curl -s localhost:8080/actuator/metrics/hikaricp.connections.active
curl -s localhost:8080/actuator/metrics/hikaricp.connections.pending
```

`xargs -P 50` runs 50 curls in parallel. With fast queries, `pending` stays at `0.0`: the pool is not your bottleneck, so leave it alone.

**Step 4: break it on purpose.** Set `maximum-pool-size: 2`, and add `Thread.sleep(200);` inside a `@Transactional` service method that `GET /notes` calls. That's a slow call holding a connection. Run step 3 again: `pending` climbs well above zero, and some requests fail after the timeout.

**Step 5: fix it the right way.** Remove the sleep, which stands in for slow work inside a transaction, and set the pool back to `10`. `pending` drops back to `0.0`. You fixed the cause (connections held too long), not the symptom.

## 5. Common beginner mistakes

- **Making the pool huge "to be safe".** It overloads the database and can pass its session limit once you run several instances.
- **Doing slow work inside `@Transactional`.** HTTP calls, file uploads or sleeps keep a connection borrowed and starve everyone else.
- **Expecting virtual threads to speed up slow queries.** They make waiting cheap, not work fast. A 2-second query is still 2 seconds.
- **Turning on virtual threads and forgetting the pool.** The line just moves to HikariCP. Watch `hikaricp.connections.pending`.
- **Tuning without measuring.** Change one thing at a time and compare the metrics before and after.

## 6. Interview corner

### Q1. What is a connection pool and why do we need one?
- **What it is:** a set of already-open database connections that requests borrow and return. HikariCP is Spring Boot's default, with 10 connections by default.
- **The goal:** skip the TCP, TLS and login steps on every request, and cap how many sessions hit the database.
- **Notes app example:** each `GET /notes` borrows a connection for a few milliseconds and returns it, so 10 connections serve many requests per second.

### Q2. What happens when the pool runs out of connections?
- **What it is:** new requests wait in line. After the connection timeout (30 seconds by default), HikariCP throws and the request fails.
- **The goal:** protect the database from overload, at the cost of making callers wait.
- **Notes app example:** with a 2-connection pool and a slow call inside a transaction, `hikaricp.connections.pending` climbs. Moving the slow call out of the transaction fixes it; a bigger pool only hides it.

### Q3. What are virtual threads, and when do they help?
- **What it is:** lightweight JVM-managed threads, final in Java 21. When one blocks, it unmounts from its carrier thread, so the carrier runs other work.
- **The goal:** let simple blocking code handle many waiting requests without Tomcat's 200-thread limit.
- **Notes app example:** with `spring.threads.virtual.enabled: true`, the log shows `VirtualThread[...]` for each request. Database work is still capped by the 10 pooled connections.

### Q4. Why might enabling virtual threads not improve throughput?
- **What it is:** throughput is limited by the slowest shared resource. Virtual threads remove the thread limit, not the connection limit or the database's speed.
- **The goal:** find and fix the real bottleneck instead of assuming threads were the problem.
- **Notes app example:** if `pending` is high, more threads just make a longer line for the same 10 connections. Shorter transactions help; virtual threads alone don't.

## 7. Quick recap

- Opening a connection costs a TCP handshake, a TLS handshake, a login and a server process. A pool pays that once.
- HikariCP lends out up to 10 connections by default; requests wait, then time out, when it's empty.
- Tomcat runs each request on one of up to 200 worker threads, and blocked threads still count.
- Virtual threads unmount while waiting, so waiting is cheap. The line moves to the connection pool.
- Measure `hikaricp.connections.pending` before changing a setting, and keep transactions short.

## 8. Next up

When many requests run at the same time, they can also change the same note at the same moment. Next you'll run a real PostgreSQL, watch updates get lost, and fix it: [8.3 Concurrency and data consistency](03-concurrency-and-consistency.md).
