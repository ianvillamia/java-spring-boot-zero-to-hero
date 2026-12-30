# 7.8 Other thread-safe collections

> Builds on: [7.7 HashMap vs ConcurrentHashMap](07-hashmap-vs-concurrenthashmap.md). `ConcurrentHashMap` handles shared maps. This lesson covers the other two shapes you'll meet most: queues that let one thread hand work to another, and lists that are read far more often than they change.

## 1. What it is

Request threads finish a transfer quickly, but sending the "transfer done" message is slow. You'd like them to drop the message somewhere and move on, while another thread does the sending. That "somewhere" is a **queue**: a line where the first item in is the first one out.

```java
BlockingQueue<String> queue = new ArrayBlockingQueue<>(100);   // room for 100 items
queue.put("transfer-1");             // waits while the queue is full
String next = queue.take();          // waits while the queue is empty
```

- **`BlockingQueue`** is a thread-safe queue whose `put` and `take` can **wait**. It's the standard way for one thread to hand work to another. `ArrayBlockingQueue` and `LinkedBlockingQueue` are the common versions.
- **`CopyOnWriteArrayList`** is a `List` that copies its internal array on **every change**. Readers never lock, so it shines when reads are frequent and changes are rare.
- **`List.of(...)` / `List.copyOf(...)`** make **immutable** lists: the simplest thread-safe list of all, because nobody can change them.
- Two more you'll meet: **`ConcurrentLinkedQueue`** never waits (`poll()` returns `null` when it's empty), and **`ConcurrentSkipListMap`** is a shared map that keeps its keys sorted.

## 2. Why it matters

Two shapes keep coming up in the banking app:

1. **Handing work from fast threads to slow ones.** A queue lets request threads hand a message to a worker and move on. The worker **waits** while there's nothing to do, instead of spinning in a loop.
2. **A list read on every request, changed a few times a day**, like the fraud team's blocked account numbers. With a shared `ArrayList`, one admin change can break 200 transfer threads mid-loop with `ConcurrentModificationException`.

## 3. How it works

### 3.1 Run it: hand work through a queue

Save this as `HandOff.java`. `main` queues five messages, and a `sender` thread sends them slowly. The queue only has room for two:

```java
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

public class HandOff {

    public static void main(String[] args) throws InterruptedException {
        BlockingQueue<String> queue = new ArrayBlockingQueue<>(2);   // room for 2 messages

        Thread sender = new Thread(() -> {
            try {
                for (int i = 1; i <= 5; i++) {
                    String message = queue.take();       // waits while the queue is empty
                    System.out.println("    sent " + message);
                    Thread.sleep(500);                   // sending is slow
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();      // lesson 7.2: restore the flag and stop
            }
        }, "sender");
        sender.start();

        for (int i = 1; i <= 5; i++) {
            queue.put("transfer-" + i);                  // waits while the queue is full
            System.out.println("queued transfer-" + i);
        }
        sender.join();
        System.out.println("all 5 sent");
    }
}
```

```bash
java HandOff.java
```

```
queued transfer-1
queued transfer-2
queued transfer-3
    sent transfer-1
    sent transfer-2
queued transfer-4
    sent transfer-3
queued transfer-5
    sent transfer-4
    sent transfer-5
all 5 sent
```

Look at where `queued transfer-4` shows up: only after `sent transfer-2`. The queue was full, so `main` **waited** inside `put()` until the sender freed a slot. The first few lines may swap places on your machine.

### 3.2 What happened, step by step

1. The sender calls `take()`. While the queue is empty, it **waits** and uses no CPU (state `WAITING`, lesson [7.1](01-what-a-thread-is.md)).
2. `main` calls `put()`. The queue adds the message and wakes the sender up.
3. `main` keeps putting. With two messages already waiting, the next `put()` **waits** until the sender takes one.
4. The queue does all the locking and waking inside. It also makes everything written before `put()` visible after `take()`, so neither thread needs a lock of its own.

Step 3 is called **backpressure**: when the slow side can't keep up, the fast side slows down, instead of piling up work until memory runs out. The thread that adds work is the **producer**; the one that takes it is the **consumer**.

### 3.3 Four ways to add and take

| Action | Throws | Returns `false`/`null` | Waits | Waits up to a time limit |
|---|---|---|---|---|
| Add | `add(e)` | `offer(e)` | `put(e)` | `offer(e, time, unit)` |
| Take | `remove()` | `poll()` | `take()` | `poll(time, unit)` |

- **`ArrayBlockingQueue(1000)`** is always bounded: you pick the capacity.
- **`LinkedBlockingQueue`** is bounded only if you give it a capacity. Without one, its limit is `Integer.MAX_VALUE`, so it's effectively **unbounded**: it never pushes back, and items pile up until memory runs out.

Prefer a bounded queue, and decide what happens when it's full: wait (`put`), wait a little (`offer` with a timeout), or refuse (`offer`).

### 3.4 `CopyOnWriteArrayList`, step by step

It holds a plain array in a `volatile`-style field (lesson [7.5](05-volatile-and-visibility.md)).

- **Reading** (`get`, `contains`, looping) just reads the current array. No lock, any number of threads at once.
- **Changing** (`add`, `remove`) takes a lock, copies the whole array with the change applied, and swaps the field over to the new array. It's lesson 7.5's "copy and replace", built into a list.
- **Looping** works on a snapshot of the array, so it never throws `ConcurrentModificationException`.

The cost: every change copies the whole array. That's nothing for 10 items changed twice a day, and terrible for 100,000 items changed on every request.

## 4. Banking example

**Blocked account numbers in `TransferService`**, read on every transfer, changed rarely:

```java
private final List<String> blockedAccountNumbers = new CopyOnWriteArrayList<>();

public void blockAccount(String accountNumber) {        // an admin, rarely
    blockedAccountNumbers.add(accountNumber);           // copies the small array once
}

private void checkNotBlocked(Account account) {         // every transfer
    if (blockedAccountNumbers.contains(account.getAccountNumber())) {   // no lock
        throw new IllegalStateException("Account is blocked");
    }
}
```

200 transfer threads call `contains` at once, without waiting for anyone. When an admin blocks an account, the new array is swapped in, and the next check sees it. (A list that must match on every app copy belongs in the database; this shows the Java mechanics.)

**A notification queue**, a hand-made version of what `@Async` does for you (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)):

```java
private final BlockingQueue<TransferCompletedEvent> queue = new ArrayBlockingQueue<>(1_000);

public boolean submit(TransferCompletedEvent event) {   // request threads: the producers
    return queue.offer(event);                           // false if full: the caller decides
}

public void runWorker() throws InterruptedException {    // one worker thread: the consumer
    while (true) {
        send(queue.take());                              // waits while the queue is empty
    }
}
```

1. A transfer request calls `submit(event)`. `offer` adds it at once and returns `true`, so the request never waits for the email.
2. The worker, waiting in `take()`, wakes up with the event and sends it.
3. If the email provider is down and 1,000 events pile up, `offer` returns `false`. The request can log a warning instead of filling memory.
4. On shutdown, interrupting the worker makes `take()` throw `InterruptedException`, which ends the loop.

`TransferCompletedEvent` is an immutable record, so it's safe to pass between threads.

## 5. Common beginner mistakes

- **Sharing an `ArrayList` between threads.** Concurrent changes corrupt it, and loops throw `ConcurrentModificationException`. (`Vector` and `Stack` are old one-lock leftovers; skip them too.)
- **Using `CopyOnWriteArrayList` for a list that changes often.** Every change copies the whole array.
- **Unbounded queues.** A `LinkedBlockingQueue` with no capacity never pushes back, so a slow consumer lets items pile up until memory runs out.
- **Calling `poll()` in a tight loop** to wait for work. It burns a CPU core doing nothing. Use `take()`, or `poll` with a timeout.
- **Swallowing `InterruptedException` in a consumer loop.** Then the worker can never be stopped.
- **Changing an object after putting it in a queue.** The consumer may see it half changed. Queue immutable records.

## 6. Interview corner

### Q1. How does CopyOnWriteArrayList work, and when should you use it?
- **What it is:** Reads use the current array with no lock. Every change takes a lock, copies the array with the change, and swaps the new array in. Loops run over a snapshot.
- **The goal:** Very fast, lock-free reads for small lists that rarely change.
- **Banking example:** The blocked account numbers are checked on every transfer and changed a few times a day.

### Q2. What is a BlockingQueue, and what is it for?
- **What it is:** A thread-safe queue whose `put` waits while it's full and whose `take` waits while it's empty.
- **The goal:** Let producer threads hand work to consumer threads safely, with no busy waiting, and with backpressure when bounded.
- **Banking example:** Request threads `offer` `TransferCompletedEvent`s into an `ArrayBlockingQueue(1000)`; a worker `take`s them and sends the notifications.

### Q3. Bounded or unbounded queue?
- **What it is:** A bounded queue has a fixed capacity; an unbounded one (like `LinkedBlockingQueue` with no capacity) grows until memory runs out.
- **The goal:** Bound queues, so overload is visible and controlled instead of silently filling memory.
- **Banking example:** If the email provider goes down, the notification queue fills at 1,000 and `offer` returns `false`, so the app logs warnings instead of crashing.

### Q4. Which thread-safe collection would you use for a shared, sorted map?
- **What it is:** `ConcurrentSkipListMap`, which keeps its keys sorted and supports safe concurrent access.
- **The goal:** Sorted order and thread safety without one global lock.
- **Banking example:** An in-memory index of scheduled payments sorted by due time, read by a scheduler thread and written by request threads.

## 7. Quick recap

- `BlockingQueue` hands work from producers to consumers: `put` and `take` wait, `offer` and `poll` don't (or wait up to a time limit).
- In `HandOff`, `main` waited in `put()` while the queue was full: that's backpressure. Prefer bounded queues.
- `CopyOnWriteArrayList` gives lock-free reads and snapshot loops by copying the array on every change; use it for small, read-mostly lists.
- `List.of` / `List.copyOf` is the simplest thread-safe list; avoid `Vector`, `Stack` and a shared `ArrayList`.

## 8. Next up

The worker thread here was created and managed by hand. A thread pool packages a `BlockingQueue` and a few worker threads into one reusable tool. [7.9 ExecutorService and thread pools](09-executorservice-and-thread-pools.md) shows how, and what happens when you forget to shut one down.
