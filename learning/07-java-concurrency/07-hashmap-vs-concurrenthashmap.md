# 7.7 HashMap vs ConcurrentHashMap

> Builds on: [7.6 Atomic classes](06-atomic-classes.md), [7.4 synchronized and locks](04-synchronized-and-locks.md), and [7.3 Race conditions and shared data](03-race-conditions-and-shared-data.md). Atomic classes protect one value, but many apps share a whole map between threads. This lesson breaks a `HashMap` with ten threads, fixes it, and shows how to use the fixed map safely.

## 1. What it is

A **map** stores key → value pairs, like "account 1 → 150.00 withdrawn today". Java gives you two everyday choices:

```java
Map<Long, BigDecimal> forOneThread = new HashMap<>();               // fast, not thread-safe
Map<Long, BigDecimal> forManyThreads = new ConcurrentHashMap<>();   // built to be shared
```

- **`HashMap`** is the everyday map. It's fast, but if several threads change it at once, it quietly loses entries and reports the wrong size.
- **`ConcurrentHashMap`** lets many threads read and write at the same time, safely. It also offers **atomic** "read, change, write back" methods such as `compute` and `merge`.
- **`Hashtable`** and **`Collections.synchronizedMap(map)`** are older options: safe, but every call takes one lock on the whole map.

## 2. Why it matters

Picture a first version of the daily withdrawal limit (`dailyWithdrawalLimit` in `BankProperties`, lesson [2.6](../02-spring-core/06-profiles-and-configuration.md)). It keeps "withdrawn so far today, per account" in a map inside the singleton `AccountService`, and every withdrawal request thread updates it.

With a `HashMap`, one account's total can silently vanish, so that customer can withdraw past the limit. Nothing throws. The limit just stops working, sometimes, under load.

## 3. How it works

### 3.1 Break it: ten threads, one `HashMap`

Save this as `SharedMap.java`. Ten threads each put their own 1,000 keys, so no two threads ever touch the same key:

```java
import java.util.HashMap;
import java.util.Map;

public class SharedMap {

    static final Map<Integer, Integer> map = new HashMap<>();   // BUG: shared, not thread-safe

    public static void main(String[] args) throws InterruptedException {
        Thread[] threads = new Thread[10];
        for (int t = 0; t < 10; t++) {
            int first = t * 1_000;                  // each thread puts its own 1,000 keys
            threads[t] = new Thread(() -> {
                for (int key = first; key < first + 1_000; key++) {
                    map.put(key, key);
                }
            });
            threads[t].start();
        }
        for (Thread thread : threads) {
            thread.join();
        }

        System.out.println("Expected 10000 entries, got " + map.size());
    }
}
```

```bash
java SharedMap.java
```

```
Expected 10000 entries, got 8614
```

Run it again: 8820, 9389, 8606. Entries vanish, often hundreds of them, and nothing throws. Your numbers will differ, but they'll almost never be 10000.

### 3.2 Fix it: swap in `ConcurrentHashMap`

Change the import and the one line that creates the map:

```java
import java.util.concurrent.ConcurrentHashMap;   // instead of java.util.HashMap
static final Map<Integer, Integer> map = new ConcurrentHashMap<>();   // the fix
```

Now it prints `Expected 10000 entries, got 10000`, every run. Same ten threads, same `put` calls; only the map changed.

### 3.3 Why `HashMap` loses entries

A `HashMap` keeps an **array of buckets**. `put` uses the key's `hashCode()` to pick a bucket, and adds or replaces an entry there. It adds one to `size`, and when the map is 75% full it **resizes**: it builds an array twice as big and moves every entry across.

None of those steps is protected. Here two threads put different keys into the same empty bucket:

| Step | Thread A: put(1, ...) | Thread B: put(17, ...) | Bucket |
|---|---|---|---|
| 1 | sees the bucket is empty | | empty |
| 2 | | sees the bucket is empty | empty |
| 3 | writes entry for key 1 | | [1] |
| 4 | | writes entry for key 17 | **[17]** |

Key 1 is gone: a check-then-act on one slot (lesson 7.3). In the demo, many losses also happen during resizes, when a thread puts into the old array just as another thread throws it away.

- `size++` is a read-modify-write too, so `size()` can be wrong, and nothing makes one thread's write visible to another (lesson [7.5](05-volatile-and-visibility.md)).
- Looping over a `HashMap` while another thread changes it can throw `ConcurrentModificationException`.
- In Java 7 and older, two threads resizing at once could link entries into a circle, so the next `get` looped forever. Java 8 fixed that one; the rest remain.

### 3.4 How `ConcurrentHashMap` stays safe and fast

It uses the same array of buckets, but every step that touches shared memory is built for many threads:

1. **Reads take no lock.** `get` reads the bucket with a `volatile`-style read, so it sees the latest finished writes.
2. **A write into an empty bucket uses compare-and-set** (lesson [7.6](06-atomic-classes.md)): "if this slot is still empty, put my entry here". If another thread got there first, it tries again. No entry is lost.
3. **A write into a busy bucket locks only that bucket.** With thousands of buckets, two threads rarely want the same one, so writes seldom wait.
4. **The size lives in spread-out counters**, like `LongAdder`, and threads that arrive during a resize **help move** entries instead of waiting.

### 3.5 Atomic compound methods

A thread-safe map doesn't make **your sequence of calls** safe: `if (!map.containsKey(k)) map.put(k, v);` is still check-then-act. Use one call that does the whole read-change-write on that key:

| Method | Does atomically |
|---|---|
| `putIfAbsent(k, v)` | Put only if there's no value yet |
| `computeIfAbsent(k, fn)` | If no value, compute one with `fn` and store it |
| `compute(k, fn)` | Read the current value (or `null`), compute a new one, store it |
| `merge(k, v, fn)` | If no value, store `v`; otherwise store `fn(old, v)` |

The function runs while the bucket is locked, so keep it **short**, and **don't change other keys** of the same map inside it. Also: `ConcurrentHashMap` allows **no `null`** keys or values, and its `size()` is only a snapshot while others write.

## 4. Banking example

**Still broken: `ConcurrentHashMap`, used with separate calls.** Here's an in-memory daily limit in `AccountService` (a teaching version; see the note at the end):

```java
private final ConcurrentHashMap<Long, BigDecimal> withdrawnToday = new ConcurrentHashMap<>();

private void checkDailyLimit(Long accountId, BigDecimal amount) {
    BigDecimal newTotal = withdrawnToday.getOrDefault(accountId, BigDecimal.ZERO).add(amount);
    if (newTotal.compareTo(bankProperties.dailyWithdrawalLimit()) > 0) {
        throw new IllegalArgumentException("Daily withdrawal limit reached");
    }
    withdrawnToday.put(accountId, newTotal);   // BUG: another thread may have put in between
}
```

The map no longer corrupts, but read, check and put are three steps. With a 2,000.00 limit and 1,500.00 already withdrawn, two 400.00 withdrawals can both read 1,500.00, both pass, and both put 1,900.00. The customer took 2,300.00.

**Correct: one atomic `compute`.**

```java
private void checkDailyLimit(Long accountId, BigDecimal amount) {
    withdrawnToday.compute(accountId, (id, sofar) -> {
        BigDecimal newTotal = (sofar == null ? BigDecimal.ZERO : sofar).add(amount);
        if (newTotal.compareTo(bankProperties.dailyWithdrawalLimit()) > 0) {
            throw new IllegalArgumentException("Daily withdrawal limit reached");
        }
        return newTotal;
    });
}
```

1. Thread A's `compute(1, ...)` locks key 1's bucket, reads 1,500.00, stores 1,900.00, and unlocks.
2. Thread B's `compute(1, ...)` waited for that bucket. It reads **1,900.00**, computes 2,300.00, and throws. When the function throws, the stored value stays as it was.
3. Withdrawals on other accounts, in other buckets, never waited at all.

**The honest note.** This map lives in one process. It's empty after a restart, and three app copies would each keep their own, so a customer could withdraw the limit three times.

In the real app, "withdrawn today" comes from the `Transaction` rows, inside the withdrawal's database transaction, with the account row locked (lesson [8.3](../08-senior/03-concurrency-and-consistency.md)). `ConcurrentHashMap` is right for data that truly belongs to one process: caches (lesson [6.5](../06-mid-level/05-caching.md)), lookups built at startup, and per-process counters.

## 5. Common beginner mistakes

- **Sharing a `HashMap` between threads** "because it only gets a few writes". A few writes are enough to lose entries.
- **Thinking `ConcurrentHashMap` makes your whole method thread-safe.** Each call is safe; `get`, then `put` is not. Use `compute`, `merge` or `putIfAbsent`.
- **Slow work inside `compute` or `computeIfAbsent`.** The bucket stays locked, so a database call in there blocks other threads.
- **Putting `null` into a `ConcurrentHashMap`.** It throws `NullPointerException`.
- **Making decisions from `size()`** while other threads write. It's a snapshot.
- **Keeping money limits in process memory.** Restarts and app copies break them. Use the database.

## 6. Interview corner

### Q1. Why is HashMap not thread-safe?
- **What it is:** Its put, size update and resize are unprotected steps on shared memory, with no visibility guarantees. Concurrent writes lose entries and corrupt the size.
- **The goal of knowing this:** Never share a changing `HashMap` between threads without protection.
- **Banking example:** Two request threads putting totals for accounts 1 and 17 into the same empty bucket can overwrite each other, and account 1's daily total vanishes.

### Q2. How does ConcurrentHashMap stay thread-safe and still fast?
- **What it is:** Reads take no lock. Writes into an empty bucket use compare-and-set; writes into a busy bucket lock only that bucket. Resizing is shared among threads.
- **The goal:** Many threads reading and writing at once, waiting only on rare same-bucket collisions.
- **Banking example:** Hundreds of withdrawal threads update different accounts in parallel; only two withdrawals on the same account wait for each other.

### Q3. Hashtable, Collections.synchronizedMap, or ConcurrentHashMap?
- **What it is:** The first two put one lock around every method, so only one thread uses the map at a time. `ConcurrentHashMap` has lock-free reads, per-bucket write locks and atomic `compute`/`merge`.
- **The goal:** `ConcurrentHashMap` for shared, changing maps; `Hashtable` is legacy.
- **Banking example:** A `synchronizedMap` of daily totals makes every request queue behind one lock; `ConcurrentHashMap` lets them run in parallel.

### Q4. Is `if (!map.containsKey(k)) map.put(k, v);` thread-safe with a ConcurrentHashMap?
- **What it is:** No. Each call is safe, but another thread can put between the check and the put.
- **The goal:** Use the atomic methods: `putIfAbsent`, `computeIfAbsent`, `compute`, `merge`.
- **Banking example:** The daily limit uses one `compute(accountId, ...)`, so another withdrawal can't split "read the total, check the limit, store the new total".

## 7. Quick recap

- A `HashMap` shared by ten threads lost hundreds of its 10,000 entries, with no error.
- `ConcurrentHashMap` fixes it: lock-free reads, CAS into empty buckets, and a lock on just one bucket per busy write. `Hashtable` and `synchronizedMap` use one lock for everything.
- A safe map doesn't make a sequence of calls safe: use `compute`, `merge`, `putIfAbsent`, and keep those functions short.
- One thread: `HashMap`. Read-only: `Map.copyOf`. Shared and changing: `ConcurrentHashMap`. Money rules across app copies: the database.

## 8. Next up

Maps aren't the only collections threads share. [7.8 Other thread-safe collections](08-other-thread-safe-collections.md) hands work from one thread to another through a queue, and covers lists that are read far more often than they change.
