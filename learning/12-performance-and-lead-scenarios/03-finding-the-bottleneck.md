# 12.3 Finding the bottleneck: observability, EXPLAIN ANALYZE and thread dumps

> Builds on: [12.2 Hands-on load testing Spring Boot with k6](02-load-testing-spring-boot-with-k6.md), whose load test failed with `p(95)=353.57ms`. This lesson uses Actuator from [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md), traces from [8.7 Observability](../08-senior/07-observability.md) and row locks from [8.3 Concurrency and data consistency](../08-senior/03-concurrency-and-consistency.md) to find out why.

### Prerequisite check: JDK tools and the observability container

Two of today's tools come with the JDK, next to `java`. `jps -l` lists the Java programs running on your machine, with their process ids. `grep -v Jps` hides the line for `jps` itself:

```bash
jps -l | grep -v Jps
jstack -h
```

```
48211 org.codehaus.plexus.classworlds.launcher.Launcher
48230 com.example.demo.DemoApplication
Usage:
    jstack [-l][-e] <pid>
        (to connect to running process)
```

`DemoApplication` is the Notes app; the `Launcher` line is Maven, which started it. Then start the observability container from lesson 8.7 (Grafana with Tempo, Prometheus and Loki inside):

```bash
docker run -d --name observability -p 3000:3000 -p 4318:4318 grafana/otel-lgtm
```

## 1. What it is

Here's where this lesson ends up. Starting from 12.2's failed k6 run, you'll find these two lines in a few minutes:

```
               ->  Parallel Seq Scan on note  (cost=0.00..16571.33 rows=415 width=60) (actual time=0.027..26.155 rows=333.33 loops=3)
                     Rows Removed by Filter: 333000
```

They say PostgreSQL reads all million notes to find the 1,000 in one notebook. The **bottleneck** (lesson 8.2) is the one narrow point that slows everything else.

This lesson is a toolkit for finding it: **metrics** say something is wrong and roughly what, **traces** say where a request spends its time, and **diagnostic tools** in the database and the JVM say why.

## 2. Why it matters

When k6 fails, guessing is tempting: "add more connections", "turn on a cache", "buy a bigger server". Each guess costs a deploy and often moves the problem somewhere else.

- **Metrics** narrow it down in seconds: are requests waiting for connections, for threads, or for the database?
- **Traces** show one slow request step by step, with a time on each step.
- **Database tools** name the exact query and show how PostgreSQL runs it.
- **Thread dumps** show what every thread in the app is doing at one moment.

Used in that order, they turn "the app is slow" into one line of evidence, and one fix you can prove.

## 3. How it works

### 3.1 The triage map

Start at the top and move down only when a tool points there:

| Tool | The question it answers |
|---|---|
| `Grafana` alert rule | Are users feeling it right now? (It tells you before they do.) |
| `k6` | Is it slow, for how many users, and how slow at p95? |
| `/actuator/prometheus` | Are requests waiting for connections or threads, and how long? |
| `Tempo` or `Jaeger` trace waterfall | Inside one slow request, which step takes the time? |
| `"traceId"` in JSON logs | What exactly happened in that one request? |
| `pg_stat_statements` | Which query uses the most database time in total? |
| `EXPLAIN (ANALYZE, BUFFERS)` | How does PostgreSQL run that query, and where does the time go? |
| `pg_stat_activity` and `pg_locks` | Which sessions are waiting right now, and for whom? |
| `jstack` | What is every Java thread doing at this moment? |

### 3.2 Break it: the slow notebook page from 12.2

You already have the broken state: the notebook page from 12.1, a million notes, and `load.js` failing at 100 users. Keep the app running, start the load test again in one terminal, and use a second terminal for every tool below while it runs:

```bash
k6 run load.js
```

### 3.3 Metrics: Actuator, Micrometer and Prometheus

**Micrometer** is the library behind Actuator's metrics (lesson 6.4). **Prometheus** is a database for metrics: it **scrapes** (pulls) a page from your app every few seconds and keeps the history. **Grafana** draws graphs from it. Add the registry that writes Prometheus's text format:

```xml
<dependency>
    <groupId>io.micrometer</groupId>
    <artifactId>micrometer-registry-prometheus</artifactId>
</dependency>
```

Then share the new page, and switch on Tomcat's thread metrics, which are off by default:

```yaml
server:
  tomcat:
    mbeanregistry:
      enabled: true                  # publish Tomcat's thread metrics
management:
  endpoints:
    web:
      exposure:
        include: health, metrics, prometheus
  metrics:
    distribution:
      percentiles-histogram:
        http.server.requests: true   # time buckets, so p95 can be computed (lesson 8.7)
```

Restart, start the load test, and read the pool and thread numbers while it runs:

```bash
curl -s localhost:8080/actuator/prometheus | grep -E "^(hikaricp_connections_(active|max|pending)|tomcat_threads_busy)"
```

```
hikaricp_connections_active{pool="HikariPool-1"} 10.0
hikaricp_connections_max{pool="HikariPool-1"} 10.0
hikaricp_connections_pending{pool="HikariPool-1"} 17.0
tomcat_threads_busy_threads{name="http-nio-8080"} 29.0
```

All 10 connections are in use and 17 requests wait in line for one. Only 29 of 200 threads are busy, so threads aren't the problem. Each line is a metric name, labels in `{}`, and the current value. The ones you'll use most:

| Metric | What it tells you |
|---|---|
| `http_server_requests_seconds_count` | Requests served, split by `uri`, `method` and `status` |
| `http_server_requests_seconds_bucket` | How many requests finished within each time limit (`le="0.2"` means 0.2 s or less) |
| `http_server_requests_seconds_max` | The slowest recent request |
| `hikaricp_connections_active` | Connections borrowed right now, out of `hikaricp_connections_max` |
| `hikaricp_connections_pending` | Threads waiting for a connection; staying above 0 means the pool is a bottleneck |
| `hikaricp_connections_acquire_seconds` | Time spent waiting to borrow a connection (`_count`, `_sum`, `_max`) |
| `tomcat_threads_busy_threads` | Tomcat worker threads busy right now, out of 200 |

In production, a Prometheus server scrapes this page on a schedule. Its config names your app:

```yaml
scrape_configs:
  - job_name: notes
    metrics_path: /actuator/prometheus
    scrape_interval: 15s
    static_configs:
      - targets: ['notes-app:8080']
```

A Grafana panel then asks Prometheus for the p95 with a **PromQL** query, Prometheus's query language:

```promql
histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{uri="/notebooks/{id}/notes"}[1m])))
```

Read it inside out: `rate(...[1m])` counts per second over the last minute, `sum by (le)` adds up every copy of the app, and `histogram_quantile(0.95, ...)` turns the buckets into a p95.

Lesson 8.7 said to alert on what users feel. A Grafana **alert rule** is that same query with a line drawn on it. In Grafana, open **Alerting**, then **Alert rules**, then **New alert rule**, paste the query, and fill in the rest:

```text
Rule name:       Notebook page p95 above 200 ms
Query (A):       the histogram_quantile query above
Condition:       A is above 0.2
Pending period:  5m     (it must stay above 0.2 for 5 minutes before it fires)
Contact point:   the team's chat channel
```

Grafana checks the query every minute. When p95 stays above 0.2 seconds for five minutes, the rule **fires** and posts a message like this to the team's channel:

```text
[FIRING:1] Notebook page p95 above 200 ms
Value: A=0.354
```

`A=0.354` is the query's current value: a p95 of 354 ms. The pending period stops one slow minute from waking anyone up.

### 3.4 Traces and logs: follow one slow request

A trace shows where one request spent its time. Lesson 8.7's trace showed HTTP calls; to see every SQL statement as its own span too, add a small JDBC library next to `spring-boot-starter-opentelemetry` from 8.7:

```xml
<dependency>
    <groupId>net.ttddyy.observation</groupId>
    <artifactId>datasource-micrometer-spring-boot</artifactId>
    <version>2.3.1</version>
</dependency>
```

Then send the traces to the observability container, and write logs as JSON (lesson 6.4). Merge these keys into your `application.yml`:

```yaml
management:
  tracing:
    sampling:
      probability: 1.0             # keep every trace while learning
  opentelemetry:
    tracing:
      export:
        otlp:
          endpoint: http://localhost:4318/v1/traces
logging:
  structured:
    format:
      console: ecs                 # one JSON object per line
```

**OpenTelemetry** is the open standard behind the traces (lesson 8.7). Run the load test again, open Grafana at `http://localhost:3000`, go to **Explore**, pick **Tempo**, and search for traces of `/notebooks/{id}/notes`. Open a slow one. Its spans form a **waterfall**:

```text
 trace 75ea9273d3884335001ccafbc48ab458            0 ms                             134.6 ms
 http get /notebooks/{id}/notes                    ├────────────────────────────────┤  134.6 ms
   connection         (acquired at +0.4 ms)        ├────────────────────────────────┤  134.0 ms
     query            select from note             ├─────────────────────────────┤     125.1 ms
     result-set                                                                  ├┤    0.2 ms
```

- Each bar is a span; a bar inside another is a step inside it.
- `connection` is the time this request held a pooled connection. Its `acquired` event says when the pool handed it over: here at once.
- `query` takes 125.1 of 134.6 ms. The database is where the time goes. **Jaeger** is another trace viewer that draws the same waterfall.

Every JSON log line of that request carries the same id. Add a log line to `newestInNotebook` in `NoteService`: `log.atInfo().addKeyValue("notebookId", notebookId).log("Listed newest notes");`. Run the app with `./mvnw spring-boot:run | tee app.log` (lesson 8.7), and search for the trace id:

```bash
grep 75ea9273d3884335001ccafbc48ab458 app.log
```

```
{"@timestamp":"2026-12-22T07:19:09.960264Z","log":{"level":"INFO","logger":"com.example.demo.note.NoteService"},"process":{"pid":48206,"thread":{"name":"http-nio-8080-exec-5"}},"service":{"name":"notes","node":{}},"message":"Listed newest notes","traceId":"75ea9273d3884335001ccafbc48ab458","spanId":"122dfca3097e0e91","notebookId":941,"ecs":{"version":"8.11"}}
```

The `"traceId"` field joins the log line to the waterfall: this was notebook 941. In production, a log collector ships these lines to **Loki** (Grafana's log store) or to **ELK** (Elasticsearch, Logstash and Kibana), where you search by the `traceId` field instead of using `grep`.

### 3.5 Which query? `pg_stat_statements`

The trace blamed one query. **`pg_stat_statements`** is a PostgreSQL extension that adds up the time of every query the server runs. It loads when PostgreSQL starts, so switch it on and restart the container. A restart keeps your data:

```bash
docker exec notes-db psql -U notes -d notes -c "ALTER SYSTEM SET shared_preload_libraries = 'pg_stat_statements';"
docker restart notes-db
docker exec notes-db psql -U notes -d notes -c "CREATE EXTENSION pg_stat_statements;"
```

```
ALTER SYSTEM
notes-db
CREATE EXTENSION
```

Clear the counters with `SELECT pg_stat_statements_reset();`, run `k6 run load.js` again, and ask for the three most expensive queries. Save this as `top.sql`:

```sql
SELECT calls,
       round(mean_exec_time::numeric, 1) AS mean_ms,
       round(total_exec_time::numeric)   AS total_ms,
       left(query, 70)                   AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 3;
```

```bash
docker exec -i notes-db psql -U notes -d notes < top.sql
```

```
 calls | mean_ms | total_ms |                                 query
-------+---------+----------+------------------------------------------------------------------------
  6842 |   110.8 |   758099 | select n1_0.id,n1_0.content,n1_0.created_at,n1_0.notebook_id,n1_0.titl
  6842 |     0.0 |      118 | BEGIN READ ONLY
     1 |     0.1 |        0 | SELECT pg_stat_statements_reset()
(3 rows)
```

- **`total_ms`** sorts by total cost: a query that's fast but runs a million times still shows up.
- **`mean_ms`:** 110.8 ms per call under load, against 0.0 for everything else.
- **`BEGIN READ ONLY`** is the start of the `@Transactional(readOnly = true)` method itself.
- `::numeric` turns the number into a type `round` accepts.

Drop `left(query, 70)` to see the whole statement:

```sql
select n1_0.id,n1_0.content,n1_0.created_at,n1_0.notebook_id,n1_0.title from note n1_0
where n1_0.notebook_id=$1 order by n1_0.created_at desc fetch first $2 rows only
```

That's Hibernate's SQL for `findTop20ByNotebookIdOrderByCreatedAtDesc`. `$1` and `$2` stand for the values, and `fetch first ... rows only` is standard SQL for `LIMIT`.

### 3.6 Why is it slow? `EXPLAIN (ANALYZE, BUFFERS)`

Lesson 5.1 used `EXPLAIN` to see a query's plan without running it. **`EXPLAIN (ANALYZE, BUFFERS)`** really runs the query and adds what happened: real times, real row counts, and how much data it read. Save this as `explain.sql`:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title, content, created_at, notebook_id
FROM note
WHERE notebook_id = 7
ORDER BY created_at DESC
FETCH FIRST 20 ROWS ONLY;
```

```bash
docker exec -i notes-db psql -U notes -d notes < explain.sql
```

```
 Limit  (cost=17697.31..17697.36 rows=20 width=60) (actual time=30.579..33.233 rows=20.00 loops=1)
   Buffers: shared hit=11366
   ->  Sort  (cost=17697.31..17699.80 rows=995 width=60) (actual time=30.577..33.228 rows=20.00 loops=1)
         Sort Key: created_at DESC
         Sort Method: top-N heapsort  Memory: 27kB
         Buffers: shared hit=11366
         ->  Gather  (cost=1000.00..17670.83 rows=995 width=60) (actual time=0.175..32.925 rows=1000.00 loops=1)
               Workers Planned: 2
               Workers Launched: 2
               Buffers: shared hit=11363
               ->  Parallel Seq Scan on note  (cost=0.00..16571.33 rows=415 width=60) (actual time=0.027..26.155 rows=333.33 loops=3)
                     Filter: (notebook_id = 7)
                     Rows Removed by Filter: 333000
                     Buffers: shared hit=11363
 Execution Time: 33.275 ms
```

Read a plan from the most indented line upwards, because the innermost step runs first:

- **`Parallel Seq Scan on note`:** a **sequential scan** reads every row of the table. "Parallel" splits it over three processes: two workers plus the main one, so `loops=3`.
- **`rows=333.33 loops=3`:** numbers per process. Three processes found 1,000 matching rows together.
- **`Rows Removed by Filter: 333000`:** also per process. About 999,000 rows were read and thrown away to find 1,000.
- **`actual time=0.027..26.155`:** milliseconds until the first row and until the last row.
- **`Buffers: shared hit=11363`:** PostgreSQL reads data in 8 kB pages. 11,363 pages is about 89 MB, all found in its memory cache.
- **`cost=...`** is the planner's estimate in its own units. `actual` is what really happened.

Right after a `docker restart notes-db`, the cache is empty, and the same plan shows pages coming from disk instead:

```
   Buffers: shared hit=3 read=11363
```

`hit` counts pages found in PostgreSQL's memory; `read` counts pages it had to fetch from disk (or from the operating system's cache). A big `read` number is a slow query getting slower.

### 3.7 Fix it: an index, proved twice

The query filters on `notebook_id` and sorts on `created_at`. An index on both, in that order, lets PostgreSQL jump to notebook 7 and read its notes already sorted (lesson 5.1). Add it as a Flyway migration (lesson 5.5), using your next free version number:

```sql
-- src/main/resources/db/migration/V3__index_note_by_notebook.sql
CREATE INDEX idx_note_notebook_created ON note (notebook_id, created_at DESC);
```

Restart the app so Flyway runs it (about half a second on a million rows), and run `explain.sql` again:

```
 Limit  (cost=0.42..77.80 rows=20 width=60) (actual time=0.055..0.175 rows=20.00 loops=1)
   Buffers: shared hit=3 read=24
   ->  Index Scan using idx_note_notebook_created on note  (cost=0.42..3849.63 rows=995 width=60) (actual time=0.054..0.172 rows=20.00 loops=1)
         Index Cond: (notebook_id = 7)
         Index Searches: 1
         Buffers: shared hit=3 read=24
 Execution Time: 0.189 ms
```

- **`Index Scan using idx_note_notebook_created`:** PostgreSQL walks the index straight to notebook 7, newest first, and stops after 20 rows.
- **`Index Cond`** replaces `Filter`: no rows read and thrown away. `Index Searches: 1` means one trip into the index.
- **27 pages instead of 11,366**, and 0.189 ms instead of 33 ms.

The plan is the first proof. The second is the test that failed. Run `k6 run load.js` again:

```
    http_req_duration
    ✓ 'p(95)<200' p(95)=9.49ms

    http_req_duration..............: avg=5.28ms min=1.02ms med=5.07ms max=57.13ms p(90)=8.21ms p(95)=9.49ms
    http_req_failed................: 0.00%  0 out of 9010
```

From 353.57 ms to 9.49 ms. `pg_stat_statements` agrees: the same query now averages 0.1 ms.

### 3.8 Break it: requests waiting for a connection

Now a different problem, with the same page. Lesson 8.2 warned about slow work inside a transaction. Put some in `NoteService`, where the `Thread.sleep` stands in for a slow call to another service:

```java
@Transactional(readOnly = true)
public List<NoteResponse> newestInNotebook(Long notebookId) throws InterruptedException {
    List<NoteResponse> notes = noteRepository.findTop20ByNotebookIdOrderByCreatedAtDesc(notebookId).stream()
            .map(NoteResponse::from)
            .toList();
    Thread.sleep(500);    // slow work while the transaction still holds its connection
    return notes;
}
```

Add `throws InterruptedException` to the controller method too. Restart, run `k6 run load.js`, and read the metrics halfway through:

```
hikaricp_connections_acquire_seconds_max{pool="HikariPool-1"} 7.185
hikaricp_connections_active{pool="HikariPool-1"} 10.0
hikaricp_connections_pending{pool="HikariPool-1"} 70.0
tomcat_threads_busy_threads{name="http-nio-8080"} 81.0
```

70 requests are waiting for a connection, and one waited 7.2 seconds. k6 fails with `p(95)=4.11s` at only 18 requests per second. The database is idle, so the trace's `connection` bar is long while its `query` bar is tiny. Which code holds the connections?

### 3.9 Thread dumps with `jstack`

A **thread dump** is a snapshot of every thread in a running JVM, with the method each one is in right now. **`jstack`** takes one. Use the process id from `jps -l`, while the load test runs:

```bash
jstack 48230 > dump.txt
grep -c "HikariPool.getConnection(HikariPool.java:160)" dump.txt
grep -c "NoteService.newestInNotebook(NoteService.java" dump.txt
```

```
71
10
```

71 threads are waiting for a connection, and 10 threads are inside `newestInNotebook` itself. Here's one of the 71, trimmed to the lines that matter. Read a stack from the top: the top line is what the thread is doing now, and each line below called the one above it:

```
"http-nio-8080-exec-1" #43 [37379] daemon prio=5 os_prio=31 cpu=486.10ms elapsed=51.95s tid=0x000000768205a300 nid=37379 waiting on condition  [0x000000017480e000]
   java.lang.Thread.State: TIMED_WAITING (parking)
	at jdk.internal.misc.Unsafe.park(java.base@21.0.13.1/Native Method)
	at java.util.concurrent.SynchronousQueue.poll(java.base@21.0.13.1/SynchronousQueue.java:338)
	at com.zaxxer.hikari.util.ConcurrentBag.borrow(ConcurrentBag.java:163)
	at com.zaxxer.hikari.pool.HikariPool.getConnection(HikariPool.java:160)
	at com.zaxxer.hikari.HikariDataSource.getConnection(HikariDataSource.java:127)
	at org.springframework.orm.jpa.JpaTransactionManager.doBegin(JpaTransactionManager.java:411)
	at com.example.demo.note.NoteService$$SpringCGLIB$$0.newestInNotebook(<generated>)
```

- **`"http-nio-8080-exec-1"`** is a Tomcat worker thread (lesson 8.2).
- **`TIMED_WAITING (parking)`:** it's paused, waiting with a time limit, which is HikariCP's 30-second connection timeout.
- **`HikariPool.getConnection`** under **`JpaTransactionManager.doBegin`:** the `@Transactional` proxy is trying to start a transaction and has no connection yet.

And one of the 10 that hold the connections:

```
"http-nio-8080-exec-11" #57 [30731] daemon prio=5 os_prio=31 cpu=128.16ms elapsed=44.97s tid=0x0000007684b74700 nid=30731 waiting on condition  [0x000000017609f000]
   java.lang.Thread.State: TIMED_WAITING (sleeping)
	at java.lang.Thread.sleep0(java.base@21.0.13.1/Native Method)
	at java.lang.Thread.sleep(java.base@21.0.13.1/Thread.java:509)
	at com.example.demo.note.NoteService.newestInNotebook(NoteService.java:25)
```

Ten threads sleep inside the transaction, each holding one of the ten connections, while 71 threads queue behind them. Take two or three dumps a few seconds apart: a thread stuck in the same place every time is your suspect.

### 3.10 Fix it: give the connection back sooner

The fix is lesson 8.2's rule: no slow work inside a transaction. In the Notes app, delete the `Thread.sleep`. In a real app, move the slow call before or after the `@Transactional` method, so the connection goes back to the pool first.

Restart and run `k6 run load.js` again: `hikaricp_connections_pending` stays at `0.0`, and the threshold passes with `p(95)=9.49ms` as in 3.7.

A bigger pool would only have hidden it: the sleeping threads would hold 20 connections instead of 10, and the queue would come back with more users.

### 3.11 Break it: a lock that never lets go

The last kind of waiting happens inside PostgreSQL. Open two psql sessions in two terminals with `docker exec -it notes-db psql -U notes -d notes` (`-it` makes it interactive). In the first, lock a note (lesson 8.3) and then do nothing:

```sql
BEGIN;
SELECT id, title FROM note WHERE id = 1 FOR UPDATE;
```

In the second, edit the same note. It hangs:

```sql
UPDATE note SET title = 'Groceries (edited)' WHERE id = 1;
```

**`pg_stat_activity`** is a built-in view with one row per database session: what it's running and what it's waiting for. From a third terminal:

```sql
SELECT pid, state, wait_event_type, wait_event,
       now() - xact_start AS xact_age, left(query, 45) AS query
FROM pg_stat_activity
WHERE datname = 'notes' AND pid <> pg_backend_pid();
```

```
 pid |        state        | wait_event_type |  wait_event   |    xact_age     |                     query
-----+---------------------+-----------------+---------------+-----------------+-----------------------------------------------
 151 | idle in transaction | Client          | ClientRead    | 00:00:03.963075 | SELECT id, title FROM note WHERE id = 1 FOR U
 157 | active              | Lock            | transactionid | 00:00:03.035766 | UPDATE note SET title = 'Groceries (edited)'
(2 rows)
```

- **`idle in transaction`:** session 151 opened a transaction, holds its lock, and is doing nothing. `ClientRead` means it waits for its client to send the next command.
- **`wait_event_type = Lock`:** session 157 waits for a lock.
- `pg_backend_pid()` is your own session, left out of the list.

**`pg_locks`** lists every lock, held or wanted. `pg_blocking_pids(pid)` names the sessions that block one:

```sql
SELECT pid, locktype, mode, granted, pg_blocking_pids(pid) AS blocked_by
FROM pg_locks
WHERE NOT granted;
```

```
 pid |   locktype    |   mode    | granted | blocked_by
-----+---------------+-----------+---------+------------
 157 | transactionid | ShareLock | f       | {151}
(1 row)
```

`granted = f` means still waiting, and `{151}` is the session to look at. In an app, an `idle in transaction` row means code opened a transaction and is busy with something else.

### 3.12 Fix it: end transactions fast, and lock in one order

Type `COMMIT;` in the first session. The second one finishes at once with `UPDATE 1`. In the app, the same rule as 3.10 applies: keep transactions short, and never wait for anything slow while holding a row lock.

Locks taken in opposite orders are worse. Session A updates note 1 then note 2, while session B updates note 2 then note 1. Each waits for the other forever, so PostgreSQL cancels one after a second:

```
ERROR:  deadlock detected
DETAIL:  Process 185 waits for ShareLock on transaction 780; blocked by process 184.
Process 184 waits for ShareLock on transaction 779; blocked by process 185.
HINT:  See server log for query details.
CONTEXT:  while updating tuple (0,2) in relation "note"
```

PostgreSQL's server log keeps both statements. `docker logs` prints a container's output, which here is that log. `2>&1` sends the log's error stream into `grep` too:

```bash
docker logs notes-db 2>&1 | grep -A4 "deadlock detected"
```

```
2026-12-22 06:32:45.218 UTC [185] ERROR:  deadlock detected
2026-12-22 06:32:45.218 UTC [185] DETAIL:  Process 185 waits for ShareLock on transaction 780; blocked by process 184.
	Process 184 waits for ShareLock on transaction 779; blocked by process 185.
	Process 185: UPDATE note SET title = 'A' WHERE id = 2;
	Process 184: UPDATE note SET title = 'B' WHERE id = 1;
```

The fix is lesson 8.3's rule: always lock rows in the same order, such as the smallest id first. Then the second session waits its turn instead of deadlocking.

## 4. Notes app example

The toolkit as a five-minute runbook for the Notes app. Run it top to bottom while a k6 test is failing:

| Step | Run | Healthy | Points to |
|---|---|---|---|
| 1. Pool and threads | `curl -s localhost:8080/actuator/prometheus \| grep -E "^(hikaricp_connections_pending\|tomcat_threads_busy)"` | `pending` 0, a few busy threads | A pool or thread problem: steps 2 and 5 |
| 2. One slow trace | Grafana, Explore, Tempo | `query` spans are a small part of the request | Big `query` bars: step 3. A long wait before `acquired`: step 5 |
| 3. Top queries | `docker exec -i notes-db psql -U notes -d notes < top.sql` | Means of a few ms | The slowest query: step 4 |
| 4. The plan | `docker exec -i notes-db psql -U notes -d notes < explain.sql` | `Index Scan`, few buffers | `Seq Scan` with a big `Rows Removed by Filter`: an index |
| 5. Threads | `jstack <pid> > dump.txt` | Few threads in `HikariPool.getConnection` | Who holds the connections: slow work in a transaction |
| 6. Locks | `pg_stat_activity` and `pg_locks` queries | No `Lock` waits, no old `idle in transaction` | A transaction left open, or locks in different orders |

Fix one thing, then re-run the same k6 test. The fix is done when the threshold passes.

## 5. Common beginner mistakes

- **Adding connections first.** A bigger pool hides slow work in transactions and overloads the database. Find who holds the connections.
- **Reading `cost` as time.** `cost` is the planner's guess; `actual time` is what happened. Use `ANALYZE`.
- **Forgetting `loops`.** In a parallel plan, rows and times are per process. Multiply by `loops`.
- **Running `EXPLAIN ANALYZE` on an `UPDATE` or `DELETE` you care about.** `ANALYZE` really runs the statement. Wrap it in `BEGIN;` and `ROLLBACK;`.
- **One thread dump.** A single snapshot can catch a thread passing through. Take a few, seconds apart.
- **Leaving tracing at `1.0` in production.** Keep a share of the traces, like `0.1` (lesson 8.7).

## 6. Interview corner

### Q1. How would you find out why a Spring Boot endpoint is slow under load?
- **What it is:** Start broad and narrow down: metrics for waiting (pool, threads, latency), a trace for the slow step, `pg_stat_statements` and `EXPLAIN (ANALYZE, BUFFERS)` for queries, `jstack` for threads.
- **The goal:** Evidence for one cause before changing anything.
- **Notes app example:** Metrics showed 17 requests waiting, the trace showed a 125 ms query, and the plan showed a `Parallel Seq Scan` removing 999,000 rows.

### Q2. How do you read `EXPLAIN (ANALYZE, BUFFERS)` output?
- **What it is:** Read from the innermost node up. Compare `actual time` and `rows`, look for `Seq Scan` with a big `Rows Removed by Filter`, and check `Buffers` for pages hit and read.
- **The goal:** Know whether the database reads far more data than the query returns.
- **Notes app example:** 11,366 pages for 20 notes before the index; 27 pages and an `Index Scan` after.

### Q3. What does a thread dump tell you about connection pool exhaustion?
- **What it is:** Threads parked in `HikariPool.getConnection` are waiting for a connection; the threads holding connections show what they're doing instead.
- **The goal:** Find the code that keeps connections too long.
- **Notes app example:** 71 threads waited in `HikariPool.getConnection` while 10 slept inside `NoteService.newestInNotebook`.

### Q4. What do `pg_stat_activity` and `pg_locks` show?
- **What it is:** `pg_stat_activity` has one row per session with its state and wait; `pg_locks` lists every lock, with `granted = f` for waiters.
- **The goal:** See who waits for whom, right now.
- **Notes app example:** An `idle in transaction` session held note 1's lock, and `pg_blocking_pids` pointed the waiting `UPDATE` at it.

## 7. Quick recap

- A Grafana alert rule fires when a PromQL query, like the p95, stays over its line for the pending period.
- Metrics first: `hikaricp_connections_pending`, `tomcat_threads_busy_threads` and the request histogram say what kind of wait it is.
- A trace waterfall and its `"traceId"` log lines show where one request spends its time.
- `pg_stat_statements` names the costliest query; `EXPLAIN (ANALYZE, BUFFERS)` shows how it runs.
- `jstack` shows threads parked in `HikariPool.getConnection`, and the ones holding connections.
- `pg_stat_activity` and `pg_locks` show lock waits; `deadlock detected` means locks in opposite orders.

## 8. Next up

You now have every tool a tech lead reaches for during an outage. [12.4 Lead incident #1: the payday 5:00 PM transaction history slowdown](04-lead-incident-payday-slowdown.md) uses them on a real-sized problem at a fictional bank, from the first alert to the proof that the fix worked.
