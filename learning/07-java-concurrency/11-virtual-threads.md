# 7.11 Virtual threads in Java 21

> Builds on: [7.10 Future and CompletableFuture](10-future-and-completablefuture.md), [7.9 ExecutorService and thread pools](09-executorservice-and-thread-pools.md), and [7.1 What a thread is](01-what-a-thread-is.md). Pools exist because platform threads are expensive. Java 21's virtual threads are cheap enough that you can stop pooling them. This lesson covers the plain-Java side; lesson [8.2](../08-senior/02-performance-pools-virtual-threads.md) turns them on in Spring Boot.

## 1. What it is

Since Java 21, there are two kinds of thread:

- A **platform thread** is the classic Java thread, a thin wrapper around a real operating system thread. Everything in lessons 7.1 to 7.10 used platform threads.
- A **virtual thread** is managed by the **JVM** instead of the operating system. In your code it's a normal `java.lang.Thread`, with the same methods, but it costs very little memory and is very quick to create. One app can have **millions**.

The trick: a virtual thread doesn't own an OS thread. It **borrows** one only while it's running code, and gives it back while it waits. You create them like this:

```java
Thread.ofVirtual().start(task);                       // builder, like Thread.ofPlatform() in 7.2
Thread.startVirtualThread(task);                      // shortcut
ExecutorService ex = Executors.newVirtualThreadPerTaskExecutor();   // one new virtual thread per task
```

## 2. Why it matters

Most of a banking request's life is **waiting**: for PostgreSQL, for a partner bank's API, for the email provider. A platform thread that waits still holds its OS thread and its stack memory while doing nothing.

That's why platform threads are pooled and limited: Tomcat has around 200 request threads by default. If all 200 are waiting on a slow partner API, request 201 waits at the door, even though the CPU is almost idle.

Virtual threads make waiting nearly free, so you can give every task its own thread and keep writing simple, step-by-step code.

## 3. How it works

### 3.1 Run it: 10,000 threads that each wait a second

Save this as `ManyWaits.java`. It starts 10,000 tasks, each on its own virtual thread, and each one sleeps for a second, like a slow API call:

```java
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

public class ManyWaits {

    public static void main(String[] args) {
        AtomicInteger done = new AtomicInteger();           // lesson 7.6
        long start = System.currentTimeMillis();

        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 10_000; i++) {
                executor.submit(() -> {
                    Thread.sleep(1000);                     // wait 1 second, like a slow API call
                    done.incrementAndGet();
                    return null;                            // makes it a Callable, so sleep may throw
                });
            }
        }   // close(): waits until all 10,000 tasks are done (lesson 7.9)

        long millis = System.currentTimeMillis() - start;
        System.out.println(done.get() + " tasks, each waiting 1 second, done in " + millis + " ms");
    }
}
```

```bash
java ManyWaits.java
```

```
10000 tasks, each waiting 1 second, done in 1072 ms
```

All 10,000 waited **at the same time**, so the whole run took about one second. Now swap in `Executors.newFixedThreadPool(200)`, the size of Tomcat's pool: the same program takes about **50 seconds**, because only 200 tasks can wait at once.

### 3.2 Carriers, step by step

The JVM keeps a few platform threads called **carrier threads**, about one per CPU core. Virtual threads run **on top of** them:

1. A free carrier **mounts** a ready virtual thread and runs its code.
2. The virtual thread **blocks**: a network call, `Thread.sleep`, a `BlockingQueue`, a `java.util.concurrent` lock.
3. Instead of blocking the carrier, the JVM **unmounts** it: it saves the virtual thread's stack to ordinary heap memory, and the carrier picks up another virtual thread.
4. When the wait is over, the virtual thread is ready again. A free carrier (maybe a different one) mounts it, and it continues **exactly where it left off**.

From your code's point of view, `Thread.sleep(1000)` or `accountRepository.findById(1L)` just blocks and returns, like always. Behind the scenes, no OS thread waited. That's why 10,000 sleeping threads cost almost nothing: each is a small stack on the heap, not an OS thread.

### 3.3 Platform vs virtual threads

| | Platform thread | Virtual thread |
|---|---|---|
| Backed by | One OS thread, for its whole life | Borrows a carrier only while running |
| Cost to create | Noticeable (OS call, stack memory) | Very small (a Java object) |
| How many | Thousands at most, in practice | Millions |
| While blocked | Holds its OS thread | Unmounts; the carrier runs others |
| Pooling | Yes, always pool them | **No**, create one per task |
| Speeds up CPU-heavy work? | — | **No**: same cores, same speed |
| Good for | CPU-heavy work, long-lived background threads | Many tasks that mostly wait (I/O) |

### 3.4 Don't pool them; limit what's scarce instead

A pool of platform threads did two jobs: it **reused** expensive threads, and it **limited** how much ran at once. Reuse is pointless now, so the rule is **one new virtual thread per task, never a pool of virtual threads.**

But you may still need the **limit**. A partner bank's API may accept only 20 calls at once, and the database has only 10 connections. With virtual threads, nothing stops 10,000 tasks from hitting them together.

So limit the scarce resource directly, with a **`Semaphore`**: an object holding a number of **permits**. `acquire()` takes one, waiting if none are left, and `release()` gives it back. Waiting in `acquire()` is cheap for a virtual thread, so thousands can queue without trouble.

### 3.5 Things that still need care

- **Pinning.** In Java 21, a virtual thread that blocks **inside `synchronized`** can't unmount. It stays "pinned" to its carrier, which can't run anything else. Lesson [8.2](../08-senior/02-performance-pools-virtual-threads.md) covers the fix, and why `ReentrantLock` (lesson [7.4](04-synchronized-and-locks.md)) avoids it.
- **`ThreadLocal`** gives each thread its own copy of a variable. It works, but every virtual thread is brand new, so caching something in one reuses nothing.
- **CPU-heavy work.** Building 10,000 statement PDFs is calculating, not waiting. Virtual threads don't add cores; a platform pool sized to the cores is the right tool.
- **Lessons 7.3 to 7.8 still apply.** Virtual threads are real threads sharing one heap, so they race exactly like platform threads.

Check which kind you're on with `Thread.currentThread().isVirtual()`. (Java 21 also previews structured concurrency and scoped values; preview means not final, so this course skips them.)

## 4. Banking example

The bank sends a "your statement is ready" message to 10,000 customers. Each send waits about 300 ms on the email provider, which allows at most 20 calls at once.

**With a platform pool of 20 threads** (lesson 7.9): 10,000 sends ÷ 20 at a time × 0.3 s ≈ 150 seconds, with the 20 threads waiting almost the whole time.

**With virtual threads and a semaphore:**

```java
Semaphore providerLimit = new Semaphore(20);                   // the provider's limit

try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
    for (Long customerId : customerIds) {
        executor.submit(() -> {
            providerLimit.acquire();                           // wait for one of 20 permits
            try {
                sendStatementReadyMessage(customerId);         // ~300 ms of network waiting
            } finally {
                providerLimit.release();                       // always give the permit back
            }
            return null;
        });
    }
}   // close(): waits until every task is done (lesson 7.9)
```

1. The loop creates 10,000 virtual threads, one per customer. There's no pool to size.
2. The first 20 get permits and call the provider. While they wait on the network, they unmount.
3. The other 9,980 wait cheaply in `acquire()`. Each `release()` lets the next one go.
4. `close()` returns when all 10,000 have finished.

Total time is still about 150 seconds, because the **provider's limit** of 20 is the real bottleneck. What changed: the code is one simple loop, and the limit sits right next to the call it protects. If the provider allows 100, you change one number.

There's no `synchronized` around the network call, so no pinning, and no `ThreadLocal` cache. In Spring Boot, one setting runs every request, `@Async` and `@Scheduled` task on virtual threads; that's lesson [8.2](../08-senior/02-performance-pools-virtual-threads.md).

## 5. Common beginner mistakes

- **Pooling virtual threads.** A fixed pool of 200 virtual threads brings back the old limit for no benefit. Create one per task, and limit the scarce resource with a `Semaphore`.
- **Expecting CPU-heavy work to get faster.** Same cores, same speed. Virtual threads help with waiting, not computing.
- **No limit on calls to a fragile system.** Thousands of virtual threads can overwhelm a partner API or the database in one go.
- **Blocking inside `synchronized` on Java 21.** It pins the carrier. Prefer `ReentrantLock` around blocking calls (lesson 8.2).
- **Using `ThreadLocal` as a cache.** Each virtual thread is new, so nothing is reused.
- **Thinking virtual threads remove race conditions.** They still share the heap; lessons 7.3 to 7.8 apply unchanged.

## 6. Interview corner

### Q1. What is a virtual thread?
- **What it is:** A lightweight `Thread` managed by the JVM, final since Java 21. It runs on a few carrier (platform) threads and unmounts from its carrier whenever it blocks.
- **The goal:** Make blocking cheap, so each task can have its own thread and code can stay simple and step-by-step.
- **Banking example:** 10,000 "statement ready" messages each get their own virtual thread; while they wait on the email provider, the carriers run other work.

### Q2. How are virtual threads different from platform threads?
- **What it is:** A platform thread wraps one OS thread for its whole life and holds it while blocked. A virtual thread borrows a carrier only while running, and is cheap enough to create millions.
- **The goal:** Pool and limit platform threads; don't pool virtual threads.
- **Banking example:** Statement PDFs (CPU work) use a platform pool sized to the cores; notification sends (network waiting) use one virtual thread each.

### Q3. When should you use virtual threads, and when not?
- **What it is:** Use them for many tasks that spend most of their time waiting on I/O. They don't speed up CPU-heavy work, and they don't limit how much runs at once.
- **The goal:** Pick the tool that matches the kind of work.
- **Banking example:** Calls to a partner bank's API are a good fit; computing interest for every account is not.

### Q4. If virtual threads are so cheap, why might you still need a limit?
- **What it is:** Cheap threads remove the accidental limit a pool used to give you, but the database, connection pool and partner APIs still have real limits.
- **The goal:** Protect scarce resources explicitly, for example with a `Semaphore`.
- **Banking example:** A `Semaphore(20)` keeps at most 20 calls in flight to an email provider that allows 20, while 9,980 virtual threads wait cheaply.

## 7. Quick recap

- Virtual threads (final in Java 21) are JVM-managed `Thread`s that run on a few carrier threads and unmount while blocked.
- `ManyWaits` ran 10,000 one-second waits in about a second; a 200-thread platform pool needs about 50.
- They're cheap to create and to block, so use one per task and never pool them. They help with waiting, not computing.
- Limit scarce resources with a `Semaphore`; pinning and `ThreadLocal` details are in lesson 8.2.
- They're still threads: races, locks, atomics and thread-safe collections work exactly as before.

## 8. Next up

You now have the Java building blocks. [7.12 How concurrency shows up in Spring](12-concurrency-in-spring.md) puts them back into the banking app: which threads run your beans, why a field in a singleton can leak one customer's data into another's request, and where thread-bound data lives.
