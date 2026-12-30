# 7.9 ExecutorService and thread pools

> Builds on: [7.8 Other thread-safe collections](08-other-thread-safe-collections.md) and [7.2 Creating and running threads](02-creating-and-running-threads.md). You can create threads by hand, and you've handed work to a worker through a queue. A thread pool packages both into one tool you can reuse everywhere.

## 1. What it is

Starting a brand-new thread for every small job is slow, and nothing stops you starting too many. A **thread pool** creates a few threads once and reuses them: jobs wait in a queue, and each free thread takes the next one.

```java
ExecutorService pool = Executors.newFixedThreadPool(3);   // 3 threads, made once
pool.execute(() -> buildStatement(1L));                   // a free pool thread runs it
pool.close();                                             // finish the queued work, then stop
```

You use a pool through the **`ExecutorService`** interface: "something that runs tasks, and can be shut down". The **`Executors`** class has ready-made pools: `newFixedThreadPool(4)` (exactly 4 threads), `newCachedThreadPool()` (threads as needed), `newSingleThreadExecutor()` (one task at a time, in order) and `newScheduledThreadPool(2)` (delayed or repeating tasks).

## 2. Why it matters

The bank builds monthly statements for 10,000 accounts. One new thread per account means 10,000 operating system threads at once: 10,000 stacks in memory, a CPU busy switching between them, and 10,000 queries hitting the database together.

A pool of 4 threads fixes it. At most 4 statements are built at once, the same 4 threads are reused 2,500 times each, and one call shuts everything down.

## 3. How it works

### 3.1 Break it: a pool that never lets the program end

Save this as `StatementPool.java`. Three pool threads build ten statements:

```java
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class StatementPool {

    public static void main(String[] args) {
        ExecutorService pool = Executors.newFixedThreadPool(3);   // 3 threads, made once

        for (int i = 1; i <= 10; i++) {
            int statement = i;
            pool.execute(() -> {
                String worker = Thread.currentThread().getName();
                System.out.println("statement " + statement + " built by " + worker);
                pause(200);                                        // pretend to work
            });
        }

        System.out.println("main: handed 10 statements to the pool");
        // BUG: no shutdown, so the 3 pool threads wait for more work forever
    }

    static void pause(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
```

```bash
java StatementPool.java
```

```
main: handed 10 statements to the pool
statement 2 built by pool-1-thread-2
statement 1 built by pool-1-thread-1
statement 3 built by pool-1-thread-3
statement 5 built by pool-1-thread-3
statement 4 built by pool-1-thread-1
...
statement 10 built by pool-1-thread-1
```

Two things to notice. Only three thread names ever appear, because the pool reuses them. And the program **never exits**, so press Ctrl+C. `main` is done, but the pool's threads are ordinary threads still waiting for work, and they keep the JVM alive (lesson [7.1](01-what-a-thread-is.md)).

### 3.2 Fix it: `try (ExecutorService pool = ...)`

Wrap the pool in try-with-resources. Leaving the block calls `close()` (Java 19+), which refuses new tasks, waits for every queued one, and ends the threads:

```java
try (ExecutorService pool = Executors.newFixedThreadPool(3)) {
    for (int i = 1; i <= 10; i++) {
        // ... the same pool.execute(...) as before ...
    }
}   // close(): no new tasks, wait for all 10, then end the 3 threads
System.out.println("main: all 10 built, exiting");
```

This time all ten statements print, then `main: all 10 built, exiting`, and the program ends on its own, about a second later.

### 3.3 What happens inside a pool, step by step

Most `Executors` pools are a `ThreadPoolExecutor` with a **core size** (threads it keeps even when idle), a **maximum size**, a **work queue** (a `BlockingQueue`, lesson [7.8](08-other-thread-safe-collections.md)) and a **rejection policy**. When you hand it a task:

1. **Fewer threads than the core size?** Start a new thread for it.
2. **Otherwise, queue it.** A free thread will `take()` it, just like the sender in `HandOff` (lesson 7.8).
3. **Queue full?** If it's below the maximum, start an extra thread for it.
4. **At the maximum, with a full queue?** **Reject** it. By default that throws `RejectedExecutionException`.

### 3.4 Fixed vs cached, and bounding a pool

| | Fixed (`newFixedThreadPool(n)`) | Cached (`newCachedThreadPool()`) |
|---|---|---|
| Threads | Always exactly `n` | From 0 to practically unlimited |
| When busy | Tasks wait in an **unbounded** queue | A new thread for every new task |
| Risk | Millions of waiting tasks fill memory | Thousands of threads during a burst |

Each one hides a "without limit", so production pools are often a `ThreadPoolExecutor` built directly, with a bounded queue and a rejection policy. With `CallerRunsPolicy`, a full pool makes the submitting thread run the task itself, which slows the submitter down: backpressure again. `DiscardPolicy` silently drops tasks, which is rarely acceptable in a bank.

**How many threads?** For CPU-heavy work, about the number of cores. For waiting-heavy work (database, HTTP), more, but watch the shared resource: 50 threads fighting over 10 database connections just wait in a different line. Start small and measure; lesson [8.2](../08-senior/02-performance-pools-virtual-threads.md) tunes the real app's pools.

### 3.5 Shutting down by hand, and lost exceptions

When you need a time limit, shut down by hand in three steps instead:

```java
public void buildAllStatements(List<Long> accountIds) throws InterruptedException {
    ExecutorService pool = Executors.newFixedThreadPool(4);
    for (Long id : accountIds) pool.execute(() -> buildStatement(id));
    pool.shutdown();                                       // 1. no new tasks; finish queued ones
    if (!pool.awaitTermination(30, TimeUnit.MINUTES)) {    // 2. wait for them
        pool.shutdownNow();                                // 3. interrupt anything still running
    }
}
```

`shutdownNow()` interrupts running tasks (lesson [7.2](02-creating-and-running-threads.md)). Tasks that swallow `InterruptedException` keep going.

Exceptions need care too. With `execute`, an exception prints a stack trace and nobody else hears about it. With `submit`, it's stored for whoever asks for the task's result (lesson [7.10](10-future-and-completablefuture.md)), and lost if nobody asks. Catch and log inside the task.

### 3.6 Thread pools in Spring

You've already used pools without creating one: Tomcat's request threads (lesson [7.12](12-concurrency-in-spring.md)), the `applicationTaskExecutor` behind `@Async` (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)), and HikariCP, which pools database connections instead of threads.

The Spring rule: **define a pool once, as a bean** (`@Bean(destroyMethod = "shutdown")`, or Spring's own `ThreadPoolTaskExecutor`), and Spring shuts it down when the app stops (lesson [2.4](../02-spring-core/04-bean-scopes-and-lifecycle.md)). A pool created inside a method is a new set of threads on every call, usually never shut down.

## 4. Banking example

**Monthly statements with a fixed pool:**

```java
public void buildAllStatements(List<Long> accountIds) {
    try (ExecutorService pool = Executors.newFixedThreadPool(4)) {
        for (Long accountId : accountIds) {
            pool.execute(() -> {
                try {
                    buildStatement(accountId);
                } catch (RuntimeException ex) {
                    log.error("Statement failed for account {}", accountId, ex);   // don't lose it
                }
            });
        }
    }   // close(): waits for every statement
}
```

With 10,000 account ids, 4 tasks run and 9,996 wait in the queue. At no point do more than 4 statements hit the database at once. In the Spring app, `StatementService` would get the pool injected as a bean instead (section 3.6).

## 5. Common beginner mistakes

- **A new thread, or a new pool, per task or request.** New threads on every call, often never shut down. Create one, as a bean, and reuse it.
- **Forgetting to shut down.** Like `StatementPool`, the program never exits, and in tests the threads leak from one test to the next.
- **Unbounded queues or threads in production.** Fixed pools can fill memory with waiting tasks; cached pools can create thousands of threads.
- **Losing exceptions.** Nobody sees them unless you log inside the task.
- **Sizing a pool without looking at the shared resource.** 100 threads can't do more database work than 10 connections allow.

## 6. Interview corner

### Q1. Why use a thread pool instead of creating threads?
- **What it is:** A pool creates a limited number of threads once and reuses them for many tasks taken from a queue.
- **The goal:** Skip the cost of creating threads over and over, cap how many run at once, and manage them as one unit.
- **Banking example:** 10,000 monthly statements run on 4 reused threads, so the database sees at most 4 statement queries at a time.

### Q2. What happens when you submit a task to a ThreadPoolExecutor?
- **What it is:** Below the core size, a new thread runs it. Otherwise it's queued. If the queue is full, an extra thread starts, up to the maximum. Past that, the rejection policy runs.
- **The goal:** Predictable behavior under load, with clear limits.
- **Banking example:** A notification pool with 4 core threads, 8 maximum and a queue of 500 slows the caller (`CallerRunsPolicy`) when the email provider is down.

### Q3. What's the difference between a fixed and a cached thread pool?
- **What it is:** A fixed pool has exactly `n` threads and an unbounded queue. A cached pool has no real thread limit, and removes threads that sit idle for 60 seconds.
- **The goal:** Fixed for steady work with a firm thread limit; cached for occasional short tasks. Production pools are often bounded on both sides.
- **Banking example:** A cached pool for statements would try to start a thread per account when 10,000 tasks arrive at once.

### Q4. How do you shut down an ExecutorService properly?
- **What it is:** `shutdown()` to refuse new tasks, `awaitTermination` to wait, then `shutdownNow()` to interrupt anything left. Since Java 19, try-with-resources calls `close()`, which shuts down and waits.
- **The goal:** Finish or stop work cleanly, and let the JVM exit.
- **Banking example:** `buildAllStatements` uses `try (ExecutorService pool = ...)`, so it returns only when every statement is done.

## 7. Quick recap

- A thread pool reuses a few threads to run many tasks from a queue; you use it through `ExecutorService`.
- `StatementPool` never exited because nobody shut the pool down; `try (ExecutorService pool = ...)` fixes it.
- A `ThreadPoolExecutor` grows to the core size, then queues, then grows to the maximum, then rejects. Fixed pools have an unbounded queue, cached pools unbounded threads.
- Log exceptions inside tasks, and in Spring, define pools as beans.

## 8. Next up

`submit` can hand back the task's result, which we haven't used yet. [7.10 Future and CompletableFuture](10-future-and-completablefuture.md) gets results back from background tasks, and runs two slow lookups at the same time.
