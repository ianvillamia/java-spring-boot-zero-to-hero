# 7.4 synchronized and locks

> Builds on: [7.3 Race conditions and shared data](03-race-conditions-and-shared-data.md). The `LostUpdates` counter lost about half its updates. This lesson makes the threads take turns, so `count++` behaves like one step.

## 1. What it is

A **lock** lets only one thread at a time into a piece of code, called the **critical section**. Other threads wait until it's free. This is **mutual exclusion**.

```java
static synchronized void increment() {
    count++;   // only one thread at a time gets in here
}
```

- **`synchronized`** is a keyword. Every Java object has a built-in lock, its **intrinsic lock** (or **monitor**). `synchronized` takes it on the way in and releases it on the way out, automatically.
- **`ReentrantLock`** is a class. You lock and unlock it yourself, and it can do more, such as "give up after 2 seconds".

## 2. Why it matters

In lesson 7.3, two 80.00 withdrawals from 100.00 both succeeded, because "check" and "subtract" were separate steps. If only one thread at a time can run `withdraw` on an account, the second sees 20.00 and is refused. Used carelessly, though, locks cause threads that hang forever, or an app that crawls behind one lock.

## 3. How it works

### 3.1 Fix it: `synchronized` on the 7.3 counter

Save this as `SyncCounter.java`. It's `LostUpdates` with one new method:

```java
public class SyncCounter {

    static int count = 0;

    static synchronized void increment() {   // the fix: one thread at a time
        count++;
    }

    public static void main(String[] args) throws InterruptedException {
        Runnable addMany = () -> {
            for (int i = 0; i < 100_000; i++) {
                increment();    // was: count++
            }
        };

        Thread a = new Thread(addMany, "thread-A");
        Thread b = new Thread(addMany, "thread-B");
        a.start();
        b.start();
        a.join();
        b.join();

        System.out.println("Expected 200000, got " + count);
    }
}
```

```bash
java SyncCounter.java
```

```
Expected 200000, got 200000
```

Every run, every time. Thread A takes the lock and does its read, add and write. Thread B finds the lock taken and **blocks** (state `BLOCKED`, lesson [7.1](01-what-a-thread-is.md)) until A leaves, then sees A's write. A `static synchronized` method locks the class; an instance method locks `this`.

- **A lock belongs to one object.** Threads working on *different* accounts use different locks and never wait for each other. But every access to the *same* data must use the *same* lock.
- **Locks also make changes visible.** Releasing a lock publishes your writes to the next thread that takes the same lock (lesson [7.5](05-volatile-and-visibility.md)). So readers need the lock too.
- **Locks are reentrant.** A thread that holds a lock can take it again without blocking itself, so a `synchronized` method can call another one on the same object. The lock is free once released as many times as it was taken.

### 3.2 The same fix with `ReentrantLock`

Add `import java.util.concurrent.locks.ReentrantLock;` at the top, and replace `increment()`:

```java
static final ReentrantLock lock = new ReentrantLock();

static void increment() {
    lock.lock();
    try {
        count++;
    } finally {
        lock.unlock();   // ALWAYS in finally, or one exception locks everyone out forever
    }
}
```

The output is the same: `Expected 200000, got 200000`. It's more code, but you get extras: `tryLock(2, TimeUnit.SECONDS)` gives up after 2 seconds, `lockInterruptibly()` stops waiting when interrupted (lesson [7.2](02-creating-and-running-threads.md)), and `new ReentrantLock(true)` is **fair**: waiting threads get the lock in arrival order.

Rule of thumb: `synchronized` for simple cases, `ReentrantLock` when you need a timeout, interruptible waiting or fairness. On Java 21 it also avoids "pinning" virtual threads (lessons [7.11](11-virtual-threads.md) and [8.2](../08-senior/02-performance-pools-virtual-threads.md)).

### 3.3 Deadlock

A transfer needs two locks. Suppose it locks "from" first, then "to":

| Step | Thread A: ACC-1001 → ACC-1002 | Thread B: ACC-1002 → ACC-1001 |
|---|---|---|
| 1 | locks ACC-1001 | |
| 2 | | locks ACC-1002 |
| 3 | wants ACC-1002, waits for B | |
| 4 | | wants ACC-1001, waits for A |

Both wait forever. That's a **deadlock**: nothing crashes, but two transfers never finish. A thread dump (`/actuator/threaddump`, lesson [6.4](../06-mid-level/04-logging-and-actuator.md)) shows both threads `BLOCKED`, each waiting for the other's lock.

A deadlock needs all four of these: locks only one thread can hold, a thread holding one lock while it waits for another, locks that can't be taken away, and a **cycle** of waiting. Break any one:

- **Lock ordering**: every thread takes locks in one global order, such as the smaller account number first. No cycle can form.
- **Timeouts**: with `tryLock(timeout)`, a thread that can't get the second lock gives up, releases the first, and retries or reports "account busy".

## 4. Banking example

These use in-memory `Account` objects to show the mechanics. Java locks work inside one process only, so the running app protects balances in the database (lesson [8.3](../08-senior/03-concurrency-and-consistency.md)). **The overdraft fixed with `synchronized`**: two 80.00 withdrawals from 100.00, and exactly one succeeds.

```java
public class Account {

    private BigDecimal balance;          // deposit(...) is synchronized the same way

    public synchronized void withdraw(BigDecimal amount) {
        if (balance.compareTo(amount) < 0) {
            throw new InsufficientFundsException(...);
        }
        this.balance = this.balance.subtract(amount);
    }

    public synchronized BigDecimal getBalance() {   // readers take the same lock
        return balance;
    }
}
```

**The same `withdraw` with a `ReentrantLock`**, when you want `tryLock` and friends:

```java
private final ReentrantLock lock = new ReentrantLock();

public void withdraw(BigDecimal amount) {
    lock.lock();
    try {
        // check and subtract
    } finally {
        lock.unlock();
    }
}
```

**A transfer with lock ordering**, so it can't deadlock:

```java
public void transfer(Account from, Account to, BigDecimal amount) {
    // Always lock the account with the smaller account number first
    Account first  = from.getAccountNumber().compareTo(to.getAccountNumber()) < 0 ? from : to;
    Account second = (first == from) ? to : from;

    synchronized (first) {
        synchronized (second) {
            from.withdraw(amount);    // reentrant: this thread already holds from's lock
            to.deposit(amount);
        }
    }
}
```

"ACC-1001 → ACC-1002" and "ACC-1002 → ACC-1001" now both lock ACC-1001 first. One wins; the other waits without holding anything. No cycle, no deadlock.

## 5. Common beginner mistakes

- **Locking on different objects, or only around writes.** Threads using different locks don't exclude each other, and an unlocked reader may see an old value.
- **Forgetting `unlock()` in `finally`.** One exception and the `ReentrantLock` is held forever.
- **Locking in different orders.** That's the recipe for deadlock. Pick one global order, like account number.
- **Slow work while holding a lock**, or one lock around everything. Every other thread waits. Keep critical sections short.
- **Using a Java lock to protect database rows.** Other app copies don't see it. Use database locking (lesson 8.3).

## 6. Interview corner

### Q1. How does `synchronized` work?
- **What it is:** Every object has an intrinsic lock. A `synchronized` method or block takes it on entry and releases it on exit, even on exceptions; other threads wanting it block. Releasing also makes the writes visible to the next holder.
- **The goal:** One thread at a time in a critical section, with up-to-date values.
- **Banking example:** `synchronized` on `Account.withdraw` makes "check, then subtract" one step per account, so two 80.00 withdrawals from 100.00 can't both succeed.

### Q2. `synchronized` or `ReentrantLock`?
- **What it is:** Both are reentrant locks. `synchronized` is built in and releases automatically. `ReentrantLock` needs `unlock()` in `finally`, but adds `tryLock` with timeouts, interruptible waiting and fairness.
- **The goal:** Use the simplest tool that does the job.
- **Banking example:** `synchronized` is enough for one account's `withdraw`. A transfer that must not hang on a busy account uses `tryLock(2, SECONDS)` and reports "account busy".

### Q3. What is a deadlock, and how do you prevent it?
- **What it is:** Threads each holding a lock and waiting for a lock another holds, in a cycle, so none can continue. It needs exclusive locks, hold-and-wait, no taking locks away, and a cycle.
- **The goal:** Break the cycle: one global lock order, or timeouts so a thread backs off.
- **Banking example:** Transfers ACC-1001 → ACC-1002 and back deadlock if each locks "from" first. Locking the smaller account number first removes the cycle.

## 7. Quick recap

- A lock lets one thread at a time into a critical section; `synchronized` uses every object's intrinsic lock.
- `ReentrantLock` adds `tryLock` with timeouts, interruptible waiting and fairness; always unlock in `finally`.
- Deadlock is a cycle of threads waiting on each other's locks; prevent it with a global lock order or timeouts.
- Java locks work inside one process only; database balances need database locks (lesson 8.3).

## 8. Next up

Locks gave us two things: one thread at a time, and visible changes. [7.5 volatile and visibility](05-volatile-and-visibility.md) shows a program where one thread never sees another's change at all, and the one-word fix.
