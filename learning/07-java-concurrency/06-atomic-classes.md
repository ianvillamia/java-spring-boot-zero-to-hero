# 7.6 Atomic classes

> Builds on: [7.5 volatile and visibility](05-volatile-and-visibility.md) and [7.3 Race conditions and shared data](03-race-conditions-and-shared-data.md). `volatile` makes a counter's value visible, but `count++` still loses updates. Atomic classes make that read-modify-write one indivisible step, without a lock.

## 1. What it is

Remember `LostUpdates` from lesson 7.3? Two threads shared one `count++`, and about half the updates vanished. An **atomic class** is a small box around one value that does `count++` as a single step no other thread can split:

```java
AtomicInteger count = new AtomicInteger();   // starts at 0
count.incrementAndGet();                     // read, add 1, write: one unsplittable step
```

"Atomic" means all at once: no other thread can see the update half done, or squeeze in between its steps. Each class also makes its value visible to every thread, like `volatile`. The ones you'll use most live in `java.util.concurrent.atomic`:

| Class | Holds | Typical use |
|---|---|---|
| `AtomicInteger` | an `int` | small counters |
| `AtomicLong` | a `long` | counters, id generators |
| `AtomicBoolean` | a `boolean` | "has this already happened?" flags |
| `AtomicReference<T>` | a reference to any object | swapping in a new immutable object |
| `LongAdder` | a `long` sum | counters updated by very many threads |

## 2. Why it matters

The banking app has tiny pieces of shared state that many threads update: an `AccountNumberGenerator` that must never hand out the same number twice, and a count of today's transfers.

With a plain `long` and `next++`, two customers opening accounts at the same moment can both get `ACC-1001`. With `synchronized` (lesson 7.4) it's correct, but every caller queues for a lock just to add one. Atomic classes are correct **and** usually faster here, because threads never block each other.

## 3. How it works

### 3.1 Fix it: `LostUpdates` with an `AtomicInteger`

Save this as `AtomicCounter.java`. It's `LostUpdates` from lesson 7.3 with two lines changed:

```java
import java.util.concurrent.atomic.AtomicInteger;

public class AtomicCounter {

    static final AtomicInteger count = new AtomicInteger();   // was: static int count = 0;

    public static void main(String[] args) throws InterruptedException {
        Runnable addMany = () -> {
            for (int i = 0; i < 100_000; i++) {
                count.incrementAndGet();   // was: count++
            }
        };

        Thread a = new Thread(addMany, "thread-A");
        Thread b = new Thread(addMany, "thread-B");
        a.start();
        b.start();
        a.join();
        b.join();

        System.out.println("Expected 200000, got " + count.get());
    }
}
```

```bash
java AtomicCounter.java
```

```
Expected 200000, got 200000
```

Every run, and there's no lock anywhere. Both threads call `incrementAndGet()` at full speed, and neither one ever waits for the other.

### 3.2 The everyday methods

```java
AtomicLong counter = new AtomicLong(1000);

counter.incrementAndGet();           // add 1, return the new value: 1001
counter.getAndIncrement();           // return the old value (1001), then add 1
counter.addAndGet(5);                // add 5, return the new value: 1007
counter.compareAndSet(1007, 2000);   // if it's 1007, make it 2000; returns true or false
counter.updateAndGet(v -> v * 2);    // apply a function as one step: 4000
```

Each line is one atomic step. Watch out for `counter.set(counter.get() + 1)`: that's two atomic steps with a gap between them, so it's a read-modify-write again.

### 3.3 No lock needed: compare-and-set

Modern CPUs have an instruction called **compare-and-set** (**CAS**). In one hardware step it says: "if the value is still X, make it Y and tell me it worked; otherwise change nothing and tell me it failed." `incrementAndGet()` uses it in a loop:

1. Read the current value, say 1000, and work out the new one: 1001.
2. CAS: "if it's still 1000, make it 1001".
3. If that worked, done. If another thread changed it first, go back to step 1 and try again.

Replay the race from lesson 7.3:

| Step | Thread A | Thread B | Value |
|---|---|---|---|
| 1 | reads 1000 | | 1000 |
| 2 | | reads 1000 | 1000 |
| 3 | CAS 1000→1001: succeeds | | 1001 |
| 4 | | CAS 1000→1001: **fails** (it's 1001 now) | 1001 |
| 5 | | reads 1001, CAS 1001→1002: succeeds | 1002 |

Both increments count. Thread B never waited for a lock; it noticed it was too late and retried. This style is called **lock-free**.

### 3.4 Busy counters and whole objects

When very many threads hammer the **same** atomic value, lots of CAS attempts fail and retry. `LongAdder` avoids that fight: it keeps several internal counters, lets different threads add to different ones, and adds them up when you call `sum()`. Use it for busy counters that are written far more often than read.

`AtomicReference<T>` swaps a whole object in one step. Paired with an immutable value, it handles more than plain numbers:

```java
AtomicReference<BigDecimal> total = new AtomicReference<>(BigDecimal.ZERO);
total.updateAndGet(current -> current.add(new BigDecimal("50.00")));
```

`updateAndGet` runs the same CAS loop, so **your function may run more than once**. Keep it side-effect free: compute the new value from the old one, and nothing else. No saving to the database, no sending messages, no "added 50.00" log line.

### 3.5 When one atomic isn't enough

An atomic protects **one** variable. It's **not** enough when two things must change together, like "subtract from the balance **and** add a history row": two atomic fields can each be correct while the pair is out of step. Use a lock (lesson [7.4](04-synchronized-and-locks.md)), one immutable object in an `AtomicReference`, or a database transaction (lesson [8.3](../08-senior/03-concurrency-and-consistency.md)).

## 4. Banking example

**A thread-safe account number generator.** Lesson [2.2](../02-spring-core/02-beans-component-bean-configuration.md) used a random number. Here's an in-memory version that never repeats within one running app:

```java
package com.example.bank.account;

import org.springframework.stereotype.Component;
import java.util.concurrent.atomic.AtomicLong;

@Component
class AccountNumberGenerator {

    private final AtomicLong next = new AtomicLong(1000);

    String nextNumber() {
        return "ACC-" + next.incrementAndGet();    // no two threads get the same number
    }
}
```

The generator is a singleton shared by every request thread. Two customers opening accounts at the same instant get `ACC-1001` and `ACC-1002`, in some order.

The catch: the counter lives in **this process's memory**. It starts again at 1000 after every restart, and three copies of the app would hand out the same numbers. So the real app gets account numbers from a **database sequence**, which hands out increasing numbers safely to every client.

**Counting transfers today**, for a quick look in the logs (Micrometer counters from lesson [6.4](../06-mid-level/04-logging-and-actuator.md) are the better choice for real metrics):

```java
private final LongAdder transfersToday = new LongAdder();
transfersToday.increment();          // at the end of every transfer: many threads, no lock
```

**A one-time alert with `AtomicBoolean`.** The first time the bank-wide daily limit is reached, one alert should go out, not one per thread:

```java
private final AtomicBoolean alertSent = new AtomicBoolean(false);

if (limitReached && alertSent.compareAndSet(false, true)) {
    log.warn("Daily transfer volume limit reached");   // ten threads try; exactly one wins
}
```

## 5. Common beginner mistakes

- **Using `volatile long` with `++`.** Visible, but not atomic: updates are lost. Use `AtomicLong.incrementAndGet()`.
- **Calling `get()` and then `set()`.** Two atomic steps with a gap between them. Use `incrementAndGet()` or `updateAndGet()`.
- **Side effects inside `updateAndGet`.** The function can run several times when threads collide.
- **Two atomic variables that must change together.** Each is fine alone; the pair is not. Use a lock, one immutable object, or a database transaction.
- **In-memory atomics for things that must be unique across restarts or app copies.** Account numbers belong in a database sequence.

## 6. Interview corner

### Q1. How do atomic classes work without locks?
- **What it is:** They use the CPU's compare-and-set instruction in a loop: read the value, compute the new one, CAS it in only if nobody changed it meanwhile, otherwise retry.
- **The goal:** Correct single-variable updates without blocking threads.
- **Banking example:** Two threads calling `AccountNumberGenerator.nextNumber()` at once both succeed; one CAS fails and retries, so they get `ACC-1001` and `ACC-1002`.

### Q2. What is compare-and-set (CAS)?
- **What it is:** An atomic hardware operation: "if the current value is X, set it to Y", returning whether it worked.
- **The goal:** Detect that another thread got there first, instead of overwriting its change.
- **Banking example:** `alertSent.compareAndSet(false, true)` lets exactly one thread send the "daily limit reached" alert.

### Q3. `AtomicLong` or `LongAdder`?
- **What it is:** `AtomicLong` is one value with exact reads and CAS updates. `LongAdder` spreads updates over several internal counters and sums them when read.
- **The goal:** `AtomicLong` when you need the exact current value often (or CAS); `LongAdder` for very busy counters that are mostly written.
- **Banking example:** `LongAdder transfersToday` is bumped by every transfer request thread and read only when someone asks for the total.

## 7. Quick recap

- Atomic classes (`AtomicInteger`, `AtomicLong`, `AtomicBoolean`, `AtomicReference`) make single-value updates atomic and visible; `incrementAndGet()` is the safe `count++`, with no lock.
- They use compare-and-set in a retry loop, so no thread blocks another; functions passed to `updateAndGet` must be side-effect free.
- `LongAdder` suits very busy counters; multi-value rules need a lock or a database transaction.
- In-memory atomics are per process; unique numbers across restarts and app copies come from the database.

## 8. Next up

Counters are one value. Many apps also share a whole map between threads, such as "withdrawn today, per account". [7.7 HashMap vs ConcurrentHashMap](07-hashmap-vs-concurrenthashmap.md) watches a plain `HashMap` lose entries under ten threads, then fixes it in one line.
