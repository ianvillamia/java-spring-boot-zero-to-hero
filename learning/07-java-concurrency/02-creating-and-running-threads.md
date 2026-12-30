# 7.2 Creating and running threads

> Builds on: [7.1 What a thread is](01-what-a-thread-is.md). You saw two threads run side by side. This lesson shows how to start a thread the right way, wait for it, and stop it politely.

## 1. What it is

You describe the work as a **`Runnable`** (usually a lambda), hand it to a `Thread`, and call **`start()`**:

```java
Thread worker = new Thread(() -> buildStatement(1), "worker-1");
worker.start();   // a new thread runs the lambda; this line returns at once
worker.join();    // wait here until worker-1 has finished
```

- **`start()`** asks the JVM for a real new thread, which then calls the `Runnable`'s `run()` method.
- **`join()`** makes the calling thread wait until the other thread finishes.
- **`interrupt()`** politely asks a thread to stop.

## 2. Why it matters

The bank builds a monthly statement for every account, and a few threads can share that work. But the most common bug, calling `run()` instead of `start()`, makes code *look* multi-threaded while one thread does everything. Forget `join()`, and the program reports "done" before the work is.

## 3. How it works

### 3.1 Break it: `run()` instead of `start()`

Save this as `StartVsRun.java`:

```java
public class StartVsRun {

    public static void main(String[] args) throws InterruptedException {
        Thread first = new Thread(() -> buildStatement(1), "worker-1");
        Thread second = new Thread(() -> buildStatement(2), "worker-2");
        long start = System.currentTimeMillis();

        first.run();     // BUG: a plain method call, so main does the work
        second.run();

        long took = System.currentTimeMillis() - start;
        System.out.println("All statements built in " + took + " ms");
    }

    static void buildStatement(int accountId) {
        String name = Thread.currentThread().getName();
        System.out.println(name + " builds the statement for account " + accountId);
        try {
            Thread.sleep(500);   // stands in for slow work, like loading rows
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
```

```bash
java StartVsRun.java
```

```
main builds the statement for account 1
main builds the statement for account 2
All statements built in 1009 ms
```

Every line says `main`, and it took two half-seconds in a row. `run()` is a normal method call: the **current** thread runs the code, and no new thread is ever created. The program still "works", which is why this bug hides so well.

### 3.2 Fix it: `start()`, then `join()`

Replace the two `run()` lines with these four:

```java
first.start();   // a new thread runs buildStatement; main moves on
second.start();
first.join();    // main waits for worker-1 ...
second.join();   // ... and for worker-2
```

```
worker-2 builds the statement for account 2
worker-1 builds the statement for account 1
All statements built in 507 ms
```

Two real threads, side by side, in half the time. (The first two lines may swap on your run.)

Now delete the two `join()` lines and run it again:

```
All statements built in 0 ms
worker-1 builds the statement for account 1
worker-2 builds the statement for account 2
```

`main` announced "done" before the work even started. If the next step emailed the statements, it would email nothing. `join()` also makes everything the finished thread wrote visible to the thread that joined it (lesson [7.5](05-volatile-and-visibility.md)).

### 3.3 `start()` vs `run()`, side by side

| | `thread.start()` | `thread.run()` |
|---|---|---|
| New thread? | Yes, with its own stack | No |
| Who runs the code | The new thread | The caller |
| Returns | Immediately | When the code has finished |
| Called twice | Throws `IllegalThreadStateException`: create a new `Thread` | Just runs again on the caller |

### 3.4 Ways to describe the work

Use a lambda, like the demo, or a class that implements `Runnable` when the task carries its own data (section 4). Avoid subclassing `Thread`: it mixes "what to do" with "how to run it", while a `Runnable` can run on a thread, a pool or a virtual thread.

Java 21 also has builders: `Thread.ofPlatform().name("worker-1").start(task)` makes a normal thread, and lesson [7.11](11-virtual-threads.md) adds a builder for a second, much lighter kind of thread.

### 3.5 Stopping a thread politely

Java can't safely force a thread to stop mid-work. Instead, threads cooperate:

1. Another thread calls `worker.interrupt()`. This sets the worker's **interrupt flag**; it stops nothing by itself.
2. If the worker is in `sleep`, `join` or a similar wait, that call throws **`InterruptedException`**.
3. A busy worker checks `Thread.currentThread().isInterrupted()` now and then. Either way, it finishes its current step safely and returns.

Never swallow `InterruptedException`. If you can't stop right there, restore the flag with `Thread.currentThread().interrupt()` so code higher up sees it, exactly as the demo's `catch` does.

### 3.6 Exceptions stay on their own thread

An exception thrown inside `run()` travels up the **new** thread's stack. Java prints it, that thread ends, and the caller never finds out. Catch and log inside the task (section 4), or use a `Future` (lesson [7.10](10-future-and-completablefuture.md)).

## 4. Banking example

A `Runnable` class lets each statement task carry its own account id, and catch its own errors:

```java
class StatementTask implements Runnable {
    private final Long accountId;

    StatementTask(Long accountId) { this.accountId = accountId; }

    @Override
    public void run() {
        try {
            buildStatement(accountId);            // load Transaction rows and format them
        } catch (RuntimeException ex) {
            log.error("Statement failed for account {}", accountId, ex);   // the caller won't see it
        }
    }
}
```

Two named workers, started, then joined:

```java
Thread first = Thread.ofPlatform().name("statement-worker-1").start(new StatementTask(1L));
Thread second = Thread.ofPlatform().name("statement-worker-2").start(new StatementTask(2L));
first.join();
second.join();
log.info("All statements built");
```

Named threads show up in every log line (lesson [6.4](../06-mid-level/04-logging-and-actuator.md)). In the real app, you rarely create threads by hand: `StatementService` hands the same `StatementTask` to a thread pool (lesson [7.9](09-executorservice-and-thread-pools.md)), and `@Async` (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)) uses one too. A few reused threads, not one per account.

## 5. Common beginner mistakes

- **Calling `run()` instead of `start()`.** No new thread; everything runs on the caller.
- **Not waiting with `join()`.** The caller carries on before the work is done.
- **Swallowing `InterruptedException`.** An empty `catch` hides the stop request. Restore the flag with `Thread.currentThread().interrupt()`.
- **Expecting a thread's exceptions to reach the caller.** They stay on the thread that threw them.
- **Creating one thread per item.** 10,000 accounts must not mean 10,000 platform threads. Use a pool (7.9) or virtual threads (7.11).

## 6. Interview corner

### Q1. What is the difference between `start()` and `run()`?
- **What it is:** `start()` creates a new thread, which calls `run()`, and returns immediately. Calling `run()` yourself is a normal method call on the current thread.
- **The goal:** Actually run work concurrently.
- **Banking example:** `first.start(); second.start();` builds two statements at once on `worker-1` and `worker-2`. `first.run(); second.run();` builds them one after another on `main`.

### Q2. `Runnable` or extending `Thread`?
- **What it is:** `Runnable` describes the work; `Thread` is what runs it. Extending `Thread` mixes the two.
- **The goal:** Keep the task separate, so a thread, a pool or a virtual thread can run it.
- **Banking example:** `StatementTask implements Runnable` goes to `Thread.ofPlatform()` today and to a thread pool (lesson 7.9) tomorrow, without changes.

### Q3. How do you stop a thread?
- **What it is:** Call `interrupt()`. It sets a flag and wakes the thread from `sleep` or `join` with `InterruptedException`. The thread checks the flag and stops itself.
- **The goal:** Stop safely, without leaving objects half-changed.
- **Banking example:** On shutdown, statement workers are interrupted, catch `InterruptedException`, restore the flag, and return after the current account.

### Q4. What does `join()` do?
- **What it is:** It makes the calling thread wait until the other thread finishes, and makes that thread's writes visible to the caller.
- **The goal:** Use the results of background work safely.
- **Banking example:** `main` joins both statement workers before logging "All statements built" and emailing the statements.

## 7. Quick recap

- Describe work as a `Runnable` (usually a lambda) and give it to a `Thread` or a Java 21 `Thread.ofPlatform()` builder.
- `start()` creates a new thread that calls `run()`; calling `run()` yourself stays on the current thread.
- `join()` waits for a thread to finish; a thread can be started only once.
- Stop threads politely with `interrupt()`, and never swallow `InterruptedException`.
- Exceptions in a thread stay in that thread; catch and log them there.

## 8. Next up

Two threads working on *different* accounts are easy. [7.3 Race conditions and shared data](03-race-conditions-and-shared-data.md) shows what goes wrong when two threads change the *same* data at the same time.
