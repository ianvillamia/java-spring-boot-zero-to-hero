# 7.10 Future and CompletableFuture

> Builds on: [7.9 ExecutorService and thread pools](09-executorservice-and-thread-pools.md). A pool runs tasks in the background. This lesson gets their results back, and uses `CompletableFuture` to run two slow lookups at the same time and combine them, without blocking at every step.

## 1. What it is

When you hand a task to a pool, its result doesn't exist yet. A **future** is a placeholder for that result: "a value that will exist in the future". You hold the placeholder now and collect the value later.

```java
CompletableFuture<String> name = CompletableFuture.supplyAsync(() -> loadName(7L), pool);
// ... do other work while a pool thread loads it ...
String result = name.join();   // wait for the value, once, when you need it
```

- A **`Callable<T>`** is a task that **returns a value** of type `T` (and may throw). It's the "with a result" version of `Runnable`.
- A **`Future<T>`** is what `pool.submit(callable)` hands back. Its `get()` **waits** until the result is ready.
- A **`CompletableFuture<T>`** is a more powerful future. You can attach steps that run **when** it completes, like "then combine it with another result" or "if it fails, use a fallback".

## 2. Why it matters

The banking app's home screen shows a customer's profile and their accounts: two independent database reads, say 40 ms and 60 ms. One after the other, the request takes about 100 ms. At the same time, on two threads, it takes about 60 ms, the time of the slower one.

But running in the background is only half the job. You also need to **get the results back**, **combine** them, **handle failures**, and **not wait forever** if one part hangs.

## 3. How it works

### 3.1 Run it: two slow lookups at once

Save this as `TwoLookups.java`. Each lookup takes 500 ms. It runs them one after the other first, then at the same time:

```java
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class TwoLookups {

    static String lookup(String what) {
        try {
            Thread.sleep(500);                     // pretend the database takes 500 ms
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return what;
    }

    static long since(long start) {
        return System.currentTimeMillis() - start;
    }

    public static void main(String[] args) {
        long start = System.currentTimeMillis();
        String overview = lookup("customer") + " + " + lookup("accounts");      // one, then the other
        System.out.println("one after the other: " + overview + " in " + since(start) + " ms");

        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            start = System.currentTimeMillis();
            CompletableFuture<String> customer = CompletableFuture.supplyAsync(() -> lookup("customer"), pool);
            CompletableFuture<String> accounts = CompletableFuture.supplyAsync(() -> lookup("accounts"), pool);
            overview = customer.thenCombine(accounts, (c, a) -> c + " + " + a).join();   // wait once
            System.out.println("at the same time:    " + overview + " in " + since(start) + " ms");
        }
    }
}
```

```bash
java TwoLookups.java
```

```
one after the other: customer + accounts in 1015 ms
at the same time:    customer + accounts in 508 ms
```

Half the time. Each `supplyAsync` handed its lookup to a pool thread and returned **at once**, so both lookups ran together. `thenCombine` said "when both are done, join the results", and `join()` waited once, at the very end.

### 3.2 `Callable` and `Future`: the simple version

```java
Future<String> future = pool.submit(() -> lookup("customer"));   // a Callable<String>
// ... other work ...
String customer = future.get(2, TimeUnit.SECONDS);              // wait at most 2 seconds
```

1. `submit` queues the task (lesson 7.9) and **immediately** returns a `Future` that isn't done yet.
2. A pool thread runs the task and stores the result in the `Future`, or the exception, if it threw.
3. `get()` returns the result, **blocking** until it's there. If the task threw, `get()` throws an **`ExecutionException`** with the original exception inside (`getCause()`).

`isDone()` asks whether it has finished, and `cancel(true)` tries to stop it. The limit of a plain `Future`: the only way to use its result is to block on `get()`, one future at a time.

### 3.3 `CompletableFuture`: describe the steps, don't wait between them

| Method | Meaning |
|---|---|
| `supplyAsync(supplier, pool)` | Run this on the pool; return a future at once |
| `thenApply(fn)` / `thenAccept(fn)` | When done, convert the result / use it |
| `thenCompose(fn)` | When done, start another async step that needs the result |
| `thenCombine(other, fn)` | When **both** are done, combine the two results |
| `allOf(f1, f2, ...)` / `anyOf(...)` | Completes when **all** / **any one** of them completes |
| `exceptionally(fn)` | If an earlier step failed, produce a fallback value |
| `handle((result, ex) -> ...)` | Runs on success **or** failure |
| `orTimeout(2, SECONDS)` | Fail with a `TimeoutException` if not done in time |

`thenApply(fn)` doesn't wait. It **registers** the function and returns a new future at once. When the earlier step completes, the thread that completed it runs the registered step, and so on down the chain. No thread sits blocked between steps; only the final `join()` waits.

### 3.4 When a step fails

If a step throws, its future completes **exceptionally**. Every later step is skipped, and the error travels down the chain until an `exceptionally` or `handle` deals with it, or someone calls `join()` or `get()`.

`join()` throws a `CompletionException` (unchecked) and `get()` an `ExecutionException` (checked), each with the original exception inside. Call `getCause()` to see it.

### 3.5 Which threads run the work?

Without a pool argument, `supplyAsync` runs on the JVM-wide **common pool** (`ForkJoinPool.commonPool()`). It's small, about one thread per core, and meant for short CPU work. Fill it with database or HTTP calls and you can starve every other part of the app that uses it. **For anything that waits, pass your own pool.**

### 3.6 In Spring

An `@Async` method can return a `CompletableFuture<T>` (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)), which you combine exactly as above. Two things don't move to the background thread with the work:

- **The caller's transaction.** It's tied to the caller's thread (lesson [5.3](../05-data/03-transactions.md)), so each background task starts its own `@Transactional` and borrows its own database connection.
- **Other thread-bound context**, like the logged-in user. Lesson [7.12](12-concurrency-in-spring.md) explains why.

## 4. Banking example

**The customer overview, loaded in parallel.** `OverviewService` gets `customerService`, `accountService` and an `overviewPool` bean (lesson 7.9) injected, and returns a record, `OverviewResponse(CustomerResponse customer, List<AccountResponse> accounts)`:

```java
public OverviewResponse getOverview(Long customerId) {
    CompletableFuture<CustomerResponse> customer = CompletableFuture
            .supplyAsync(() -> customerService.getCustomer(customerId), overviewPool);
    CompletableFuture<List<AccountResponse>> accounts = CompletableFuture
            .supplyAsync(() -> accountService.getAccountsByOwner(customerId), overviewPool)
            .exceptionally(ex -> List.of());              // accounts failed? show the profile anyway

    return customer
            .thenCombine(accounts, OverviewResponse::new) // when both are done, combine
            .orTimeout(2, TimeUnit.SECONDS)               // never hang the request
            .join();                                      // the request thread waits here, once
}
```

1. The request thread starts both lookups. Each `supplyAsync` returns at once.
2. Two pool threads run them at the same time, each in its own read-only transaction, with its own connection.
3. `thenCombine` and `orTimeout` register what happens next, and `join()` waits once.
4. After about 60 ms both lookups finish, the combine step runs, and `join()` returns the overview.

| Problem | Result |
|---|---|
| `getAccountsByOwner` throws | `exceptionally` turns it into an empty list; the customer still sees their profile |
| `getCustomer` throws `CustomerNotFoundException` | `join()` throws a `CompletionException` with it inside. Unwrap it (`getCause()`) and rethrow, so `GlobalExceptionHandler` (lesson [3.8](../03-fundamentals/08-error-handling.md)) can still answer 404 |
| The database hangs | After 2 seconds `orTimeout` fails the future, and `join()` throws instead of waiting forever |

**Is it worth it?** Lookups of 40 and 60 ms become one 60 ms wait. But each request now holds **two** database connections at once, and with a pool of 10 connections (lesson [8.2](../08-senior/02-performance-pools-virtual-threads.md)) on a busy day, that can make things slower overall.

Parallel calls shine for independent **remote** calls, like asking two other services. For two quick queries on the same database, measure before deciding.

## 5. Common beginner mistakes

- **Calling `join()` right after `supplyAsync`.** That's just a slower way to call the method directly. Start all the tasks first, then wait once.
- **Using the common pool for database or HTTP calls.** It can starve the whole JVM. Pass your own pool.
- **Waiting with no timeout.** A hung dependency hangs your request thread forever. Use `orTimeout` or `get(time, unit)`.
- **Forgetting that errors arrive wrapped.** Unwrap `CompletionException` and `ExecutionException` with `getCause()`.
- **Losing errors at the end of a chain.** With no `join()`, `exceptionally` or `handle`, a failure silently vanishes.
- **Expecting the caller's transaction or logged-in user in background tasks.** They're tied to the caller's thread.

## 6. Interview corner

### Q1. What is the difference between `Runnable` and `Callable`?
- **What it is:** `Runnable.run()` returns nothing and can't throw checked exceptions. `Callable.call()` returns a value and can throw.
- **The goal:** Use `Callable` when the background task has a result to hand back.
- **Banking example:** `() -> customerService.getCustomer(7L)` submitted to a pool is a `Callable<CustomerResponse>`; its `Future` holds the customer when it's ready.

### Q2. What is the difference between `Future` and `CompletableFuture`?
- **What it is:** A `Future` can only be waited on (`get`) or cancelled. A `CompletableFuture` also lets you attach steps (`thenApply`, `thenCombine`, `exceptionally`), combine many futures (`allOf`), and add timeouts.
- **The goal:** Build non-blocking pipelines instead of blocking on each result.
- **Banking example:** The overview combines two futures with `thenCombine`, falls back to an empty account list with `exceptionally`, and limits the wait with `orTimeout`.

### Q3. What's the difference between `thenApply` and `thenCompose`?
- **What it is:** `thenApply` transforms a result with a normal function. `thenCompose` takes a function that itself returns a `CompletableFuture`, and flattens it, so you don't get a future of a future.
- **The goal:** Chain dependent async steps cleanly.
- **Banking example:** `customer.thenApply(c -> c.fullName())` gets the name; `customer.thenCompose(c -> loadAccountsAsync(c.id()))` starts loading accounts once the customer is known.

### Q4. Why pass your own executor to `supplyAsync`?
- **What it is:** Without one, tasks run on the shared common pool, which is small and meant for short CPU work.
- **The goal:** Keep waiting-heavy work (database, HTTP) from starving the rest of the JVM, and control the number of threads yourself.
- **Banking example:** `OverviewService` passes `overviewPool`, a bean sized for its lookups.

## 7. Quick recap

- `Callable` returns a value; submitting it gives a `Future`, whose `get()` waits for the result or throws `ExecutionException`.
- `TwoLookups` halved the wait: `supplyAsync` started both lookups, `thenCombine` joined them, and `join()` waited once.
- Steps run when earlier ones complete, so no thread blocks between them. Errors skip ahead to `exceptionally` or `handle`.
- Pass your own pool for blocking work, and always set a timeout.
- Background tasks don't share the caller's transaction or thread-bound context.

## 8. Next up

Each background task here still needs a platform thread from a pool, and pools need sizing. Java 21 adds a different kind of thread that's cheap enough to use one per task. [7.11 Virtual threads in Java 21](11-virtual-threads.md) starts 10,000 of them in about a second.
