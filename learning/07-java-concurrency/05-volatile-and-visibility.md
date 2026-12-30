# 7.5 volatile and visibility

> Builds on: [7.4 synchronized and locks](04-synchronized-and-locks.md). Locks do two jobs: one thread at a time, and making changes visible to the next thread. This lesson is about the second job on its own.

## 1. What it is

**Visibility** asks: when one thread writes a value, when do other threads see it? In Java, without some kind of synchronization, the answer is **maybe never**. The keyword **`volatile`** on a field fixes that:

```java
static volatile boolean running = true;   // every thread always sees the latest value
```

It promises that **every read sees the latest write** to that field, and that writes made *before* a `volatile` write are visible to any thread that later reads it. It does **not** make read-modify-write safe: `volatile int count; count++` still loses updates (lesson [7.3](03-race-conditions-and-shared-data.md)).

## 2. Why it matters

The bank wants an emergency switch: an operator presses "pause transfers", and every request thread must stop accepting transfers at once. The switch is a `boolean` in the singleton `TransferService`, written by one thread and read by many.

Without `volatile` or a lock, request threads may keep seeing the old value and keep accepting transfers. No crash, no error, no log line: just a switch that silently doesn't work, and code that looks obviously correct.

## 3. How it works

### 3.1 Break it: a loop that never sees the stop

Save this as `StopFlag.java`. A worker loops while `running` is true; one second later, `main` sets it to false:

```java
public class StopFlag {

    static boolean running = true;   // BUG: not volatile

    public static void main(String[] args) throws InterruptedException {
        Thread worker = new Thread(() -> {
            long loops = 0;
            while (running) {
                loops++;             // busy work that never reads anything else
            }
            System.out.println("worker stopped after " + loops + " loops");
        }, "worker");
        worker.start();

        Thread.sleep(1000);          // let the loop run long enough to get optimized
        running = false;
        System.out.println("main set running = false");

        worker.join(2000);           // wait at most 2 seconds
        if (worker.isAlive()) {
            System.out.println("worker is still running: it never saw the change");
        }
    }
}
```

```bash
java StopFlag.java
```

```
main set running = false
worker is still running: it never saw the change
```

And the program never exits: press Ctrl+C. `main` wrote `false`, but the worker keeps looping forever. (On some machines it may stop; that unpredictability is the danger.)

### 3.2 Fix it: one word

```java
static volatile boolean running = true;   // the fix
```

```
main set running = false
worker stopped after 1606645578 loops
```

The worker stops at once and the program exits. Your loop count will differ.

### 3.3 Why the worker never saw the change

1. The loop runs millions of times, so the **JIT** (the part of the JVM that turns hot code into fast machine code while it runs) optimizes it.
2. Nothing *inside* the loop writes `running`. As far as that one thread can tell, it can't change.
3. So the JIT may read the field once and turn the loop into "loop forever if it was true".
4. `main`'s write lands in memory, but the worker never reads the field again. `volatile` forbids exactly this: every check must read the current value.

CPU **caches** (fast per-core copies of memory) and **reordering** by the compiler and CPU cause the same kind of surprise. They aren't bugs; they're why computers are fast. The **Java Memory Model** sets the rules: without synchronization between two threads, the reader has no guarantee of seeing the writer's changes, or seeing them in order.

### 3.4 Happens-before, in plain words

If action X **happens-before** action Y, everything written before X is visible to Y. The common rules:

| If... | ...then the writes before it are visible after |
|---|---|
| A thread releases a lock and another takes the same lock | lesson [7.4](04-synchronized-and-locks.md) |
| A thread writes a `volatile` field and another reads it | this lesson |
| A thread calls `start()` on a new thread | the new thread sees them |
| A thread finishes and another `join()`s it | lesson [7.2](02-creating-and-running-threads.md) |
| A constructor finishes | its `final` fields are visible to every thread |

If none of these connects the writer and the reader, there's no guarantee.

### 3.5 What `volatile` is for, and what it isn't

| Tool | One thread at a time? | Visibility? |
|---|---|---|
| Nothing | No | No |
| `volatile` | No | Yes |
| `synchronized` / `ReentrantLock` | Yes | Yes, for the same lock |
| Atomic classes (lesson [7.6](06-atomic-classes.md)) | Yes, for one value | Yes |

- **Good for:** flags (stop, pause, shutdown requested), and publishing a new **immutable** object by swapping one reference: "copy and replace".
- **Not for:** counters (`count++`) or check-then-act. Use a lock or an atomic class.

Immutable objects need no `volatile` at all. Records have only `final` fields, so `BankProperties` and `TransferRequest` are safe to share once built.

## 4. Banking example

**The emergency switch in `TransferService`:**

```java
@Slf4j
@Service
public class TransferService {

    private volatile boolean transfersPaused;      // written by admins, read by every request

    public void pauseTransfers()  { transfersPaused = true;  log.warn("Transfers paused"); }
    public void resumeTransfers() { transfersPaused = false; log.warn("Transfers resumed"); }

    @Transactional
    public TransferResponse transfer(TransferRequest request) {
        if (transfersPaused) throw new IllegalStateException("Transfers are paused");
        // ... the transfer from lesson 5.3 ...
    }
}
```

An admin request on thread `exec-9` writes `true`. A transfer on `exec-3` reads the `volatile` field, sees `true`, and is refused. A flag is a single write and a single read, so `volatile` is enough. One limit: it pauses **this copy** of the app only; with several copies, the switch would live in the database.

**Copy and replace for a fee table**, reloaded every hour:

```java
private volatile Map<String, BigDecimal> feesByCurrency = Map.of();

@Scheduled(fixedRate = 3_600_000)               // every hour (lesson 6.6)
public void reloadFees() {
    Map<String, BigDecimal> fresh = loadFeesFromDatabase();   // build a complete new map
    feesByCurrency = Map.copyOf(fresh);                       // one volatile write swaps it in
}

public BigDecimal feeFor(String currency) {
    return feesByCurrency.getOrDefault(currency, BigDecimal.ZERO);
}
```

`Map.copyOf` makes an **immutable** map. Readers see the whole old map or the whole new one, never a half-filled one, and never need a lock.

## 5. Common beginner mistakes

- **Sharing a plain field between threads because "it works on my machine".** Without `volatile` or a lock, the reader may never see the write.
- **Using `volatile` for counters.** It makes `count++` visible, not atomic. Use a lock, or the atomic classes in lesson 7.6.
- **Using `volatile` for check-then-act.** "If not paused, go" is fine for a flag; "if balance ≥ amount, subtract" needs a lock.
- **Changing the object a `volatile` field points to.** `volatile` covers the reference, not the inside. Swap in a new immutable object instead.
- **Making every field `volatile` "to be safe".** It slows reads and writes and still doesn't fix races.

## 6. Interview corner

### Q1. What does `volatile` guarantee?
- **What it is:** Reads of a `volatile` field always see the latest write, and everything written before a `volatile` write is visible to a thread that later reads it. It does not make compound actions atomic.
- **The goal:** Share simple flags and published references between threads correctly, without locks.
- **Banking example:** `private volatile boolean transfersPaused` lets an admin pause transfers, and every request thread sees it at once.

### Q2. Why might one thread not see another thread's change?
- **What it is:** CPU caches, values kept in registers, and reordering by the compiler, JIT and CPU. Without synchronization, the Java Memory Model promises no visibility.
- **The goal:** Use a happens-before link (a lock, `volatile`, `start`, `join`, `final` fields) whenever threads share data.
- **Banking example:** A statement job looping on a non-`volatile` stop flag can run forever after another thread sets it, exactly like `StopFlag`.

### Q3. `volatile` or `synchronized`?
- **What it is:** `volatile` gives visibility only. `synchronized` gives visibility **and** one thread at a time.
- **The goal:** `volatile` for single reads and writes (flags, references); a lock or an atomic class for read-modify-write and check-then-act.
- **Banking example:** The pause flag is `volatile`. The balance check and subtraction in `withdraw` need a lock, or in the real app, the database (lesson 8.3).

## 7. Quick recap

- Without synchronization, a thread may never see another thread's write, because of the JIT, caches and reordering.
- `volatile` guarantees visibility (and ordering around it), but not atomicity.
- Happens-before rules: unlock → lock, `volatile` write → read, `start()`, `join()`, and `final` fields after construction.
- Use `volatile` for flags and for swapping in new immutable objects ("copy and replace"); counters still need a lock or an atomic class.

## 8. Next up

A counter is the simplest read-modify-write, and `volatile` can't fix it. [7.6 Atomic classes](06-atomic-classes.md) fixes the `LostUpdates` counter again, this time without any lock.
