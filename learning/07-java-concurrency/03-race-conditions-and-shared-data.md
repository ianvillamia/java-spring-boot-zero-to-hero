# 7.3 Race conditions and shared data

> Builds on: [7.2 Creating and running threads](02-creating-and-running-threads.md) and [7.1 What a thread is](01-what-a-thread-is.md). Threads share the heap, and the scheduler can pause any thread at any moment. This lesson shows what happens when two threads change the same data.

## 1. What it is

A **race condition** is a bug where the result depends on the timing of two or more threads. The classic example is one innocent-looking line:

```java
count++;   // read count, add 1, write it back: three steps, not one
```

If two threads run it at the same moment, both can read the same old value, and one update is lost.

A race needs **shared mutable state**: data that is **shared** by threads, **mutable** (it can change), and **written** by at least one of them. Take away any one of the three and the race is gone.

## 2. Why it matters

Account ACC-1001 has 100.00. Two 80.00 withdrawals arrive at the same moment, one from the app and one from a card terminal. Exactly one should succeed. With a race, both succeed: the bank pays out 160.00, and the balance shows 20.00.

Races don't show up in simple tests. They appear under load, maybe once in a million requests, and can't be reproduced on demand. The only real defense is to understand them and design them out.

## 3. How it works

### 3.1 Break it: two threads, one counter

Save this as `LostUpdates.java`. Two threads each add 1 to the same counter 100,000 times:

```java
public class LostUpdates {

    static int count = 0;   // one field, shared by both threads

    public static void main(String[] args) throws InterruptedException {
        Runnable addMany = () -> {
            for (int i = 0; i < 100_000; i++) {
                count++;    // looks like one step; really read, add 1, write
            }
        };

        Thread a = new Thread(addMany, "thread-A");
        Thread b = new Thread(addMany, "thread-B");
        a.start();
        b.start();
        a.join();   // wait for both threads to finish (lesson 7.2)
        b.join();

        System.out.println("Expected 200000, got " + count);
    }
}
```

```bash
java LostUpdates.java
```

```
Expected 200000, got 104324
```

Run it again and you get a different wrong number: 108733, 72154, 110614. Every missing count is a **lost update**.

### 3.2 Fix it: stop sharing the counter

The easiest race to fix is one you never create. Give each thread its own counter, and add them up once both are done:

```java
static int countA = 0;   // only thread-A ever touches this
static int countB = 0;   // only thread-B ever touches this

// in main:
Thread a = new Thread(() -> { for (int i = 0; i < 100_000; i++) countA++; }, "thread-A");
Thread b = new Thread(() -> { for (int i = 0; i < 100_000; i++) countB++; }, "thread-B");
a.start();
b.start();
a.join();   // after join(), main sees everything thread-A wrote
b.join();
System.out.println("Expected 200000, got " + (countA + countB));
```

It prints `Expected 200000, got 200000`, every run. No two threads write the same field, so there's nothing to race on. When threads truly must share one counter, lessons [7.4](04-synchronized-and-locks.md) and [7.6](06-atomic-classes.md) fix `LostUpdates` in a line or two.

### 3.3 A lost update, step by step

`count++` is a **read-modify-write**: read the value, compute a new one, write it back. The scheduler can pause a thread between any of those steps. Say `count` is 100:

| Step | Thread A | Thread B | `count` |
|---|---|---|---|
| 1 | reads 100 | | 100 |
| 2 | | reads 100 | 100 |
| 3 | writes 101 | | 101 |
| 4 | | writes 101 | **101** |

Two increments, but `count` only went up by one. Same code, different timing, different result: that's a race. `balance = balance.add(amount)` has exactly the same shape.

### 3.4 Check-then-act: the overdraft

The second classic shape is **check-then-act**: check a condition, then act on it, as two separate steps.

```java
public void withdraw(BigDecimal amount) {
    if (balance.compareTo(amount) < 0) {                 // check
        throw new InsufficientFundsException(...);
    }
    this.balance = this.balance.subtract(amount);        // act
}
```

With 100.00 in the account, threads A and B each withdraw 80.00:

| Step | Thread A | Thread B | `balance` |
|---|---|---|---|
| 1 | checks 100.00 ≥ 80.00: yes | | 100.00 |
| 2 | | checks 100.00 ≥ 80.00: yes | 100.00 |
| 3 | subtracts, writes 20.00 | | 20.00 |
| 4 | | subtracts from the 100.00 it read, writes 20.00 | **20.00** |

Both checks passed before either withdrawal acted. 160.00 left the bank, the "never below zero" rule was broken, and one withdrawal vanished from the balance. A check is only useful if nothing can change between the check and the act.

### 3.5 Where shared mutable state hides

- **Shared, so it can race:** fields of singleton beans (every request uses the same `TransferService`, lesson [2.4](../02-spring-core/04-bean-scopes-and-lifecycle.md)), `static` fields like `count`, and collections kept in fields, like a map used as a cache (lesson [7.7](07-hashmap-vs-concurrenthashmap.md)).
- **Not shared, so safe:** local variables and parameters (each thread's own stack), and objects created inside a method and never stored anywhere shared.

### 3.6 Ways to remove a race

| Approach | Removes | Lesson |
|---|---|---|
| **Don't share**: locals, one object per thread | Shared | 2.4, 7.12 |
| **Don't mutate**: immutable records, `BigDecimal`, `String` | Mutable | this lesson |
| **Take turns**: one thread at a time in the critical section | Simultaneous writes | [7.4](04-synchronized-and-locks.md) |
| **Atomic operations**: one indivisible read-modify-write | Simultaneous writes | [7.6](06-atomic-classes.md) |
| **Thread-safe collections** | Simultaneous writes | [7.7](07-hashmap-vs-concurrenthashmap.md), [7.8](08-other-thread-safe-collections.md) |
| **Let the database decide**: row locks, version checks | Simultaneous writes, across app copies | [8.3](../08-senior/03-concurrency-and-consistency.md) |

An **immutable** object can't change after it's built, so any number of threads can share it. But careful: `BigDecimal` is immutable, yet the `balance` **field** that points to one can still be overwritten. Immutable values make sharing safe; a mutable field holding them still needs protection.

## 4. Banking example

In the running Spring app, two requests for ACC-1001 don't share one `Account` object. Each request's transaction loads **its own copy** from the database (lesson [5.2](../05-data/02-jpa-hibernate-entities-relationships.md)). But the race is still there, one level down:

1. Request A loads ACC-1001: balance 100.00.
2. Request B loads ACC-1001: balance 100.00.
3. Both check, both subtract, both commit `UPDATE accounts SET balance = 20.00`.

Same lost update, same overdraft, now on a **database row**. A Java lock in one copy of the app can't stop it, because the bank runs several copies. The real fix lives in the database: lesson [8.3](../08-senior/03-concurrency-and-consistency.md).

What *is* safe is how `TransferService` holds per-request data:

```java
public TransferResponse transfer(TransferRequest request) {
    BigDecimal amount = request.amount();    // local: on this thread's stack
    Instant now = Instant.now(clock);        // local
    // ...
}
```

`request` is a new immutable record for each HTTP request, and `amount` and `now` are locals. Nothing here is shared between request threads, so there's nothing to race on.

So why learn Java-level races? The ideas are identical (read-modify-write, check-then-act, lost updates), and plenty of state does live in Java memory: counters, caches, maps and flags inside singleton beans.

## 5. Common beginner mistakes

- **"It passed the test, so it's thread-safe."** Races are about timing. One run proves almost nothing.
- **Thinking one line of Java is one step.** `count++` and `balance = balance.add(x)` are each read-modify-write.
- **Checking, then acting, with no protection.** The check can be out of date by the time you act.
- **Storing per-request data in fields of a singleton.** Every request thread shares those fields.
- **Thinking immutable values make the holder safe.** `BigDecimal` is immutable; the `balance` field is not.
- **Fixing a database race with a Java lock.** Other app copies never see it. See lesson 8.3.

## 6. Interview corner

### Q1. What is a race condition, and how do you avoid one?
- **What it is:** A bug where the result depends on how threads' steps happen to interleave, so the same code can give different results on different runs.
- **The goal of avoiding it:** Correct shared data under any timing. Remove one ingredient: don't share (locals, stateless beans), don't mutate (immutable records), or coordinate writes (locks, atomics, thread-safe collections, database locks).
- **Banking example:** Two threads depositing into the same `Account` object both read the old balance, and one deposit is lost.

### Q2. Why isn't `count++` (or `balance = balance.add(x)`) thread-safe?
- **What it is:** It's a read-modify-write: read the value, compute a new one, write it back. Another thread can run between the steps.
- **The goal:** Spot compound actions that must become one atomic step.
- **Banking example:** Thread A reads 100.00, thread B reads 100.00, A writes 110.00, B writes 120.00, and the 10.00 deposit disappears.

### Q3. What is check-then-act, and why is it dangerous?
- **What it is:** Checking a condition and then acting on it as two separate steps, so the condition can change in between.
- **The goal:** Make the check and the action one indivisible step.
- **Banking example:** Two 80.00 withdrawals from 100.00 both pass the "enough money?" check before either subtracts, so both succeed.

## 7. Quick recap

- A race condition needs shared, mutable state with at least one writer; the result depends on timing.
- Read-modify-write (`count++`) and check-then-act (`if enough, subtract`) are the two classic shapes.
- Races cause lost updates and broken rules, like two withdrawals that both succeed.
- Fix them by not sharing, not mutating, or coordinating access (locks, atomics, thread-safe collections).
- In the real bank, balance races happen on database rows across app copies, so they're solved in the database (lesson 8.3).

## 8. Next up

Sometimes threads really must share one counter or one balance. The simplest way to coordinate them is to make them take turns. [7.4 synchronized and locks](04-synchronized-and-locks.md) fixes `LostUpdates`, with its one shared `count`, so it prints 200000 every time.
