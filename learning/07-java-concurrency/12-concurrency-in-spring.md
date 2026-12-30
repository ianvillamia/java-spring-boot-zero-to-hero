# 7.12 How concurrency shows up in Spring

> Builds on: [7.11 Virtual threads in Java 21](11-virtual-threads.md) and the rest of Part 7, plus [2.4 Bean scopes and lifecycle](../02-spring-core/04-bean-scopes-and-lifecycle.md) and [6.6 Async work and scheduling](../06-mid-level/06-async-and-scheduling.md). You've seen threads, races, locks, atomics, concurrent collections, pools, futures and virtual threads in plain Java. This lesson puts them back into the running banking app.

## 1. What it is

A Spring Boot web app is **multi-threaded**, even if you never write `new Thread`. Every request runs on its own thread, and all of those threads call the **same** bean objects:

```java
@Service                                    // one TransferService object for the whole app...
public class TransferService {

    public TransferResponse transfer(TransferRequest request) {
        // ...and 200 request threads can be in here at the same moment
    }
}
```

- **Thread-per-request**: each HTTP request runs start to finish on one thread, from Tomcat's pool, or a new virtual thread when those are switched on.
- **Shared singletons**: the default bean scope is singleton (lesson 2.4), so every request thread uses the same `TransferService`.
- **Thread-bound context**: Spring ties some per-request information to the current thread: the database transaction, the logged-in user, the current request.
- **Background threads**: `@Async` methods and `@Scheduled` jobs run on Spring's own pools (lesson 6.6).

## 2. Why it matters

Most Spring concurrency bugs come from forgetting one of those four facts. None of them shows up in a quick test with one request; all of them show up on payday:

- "The account being processed" kept in a field of a service, so under load, one customer's statement shows another customer's transactions.
- A `HashMap` used as a quick cache in a singleton, losing entries (lesson [7.7](07-hashmap-vs-concurrenthashmap.md)).
- An `@Async` method that expects the caller's transaction or logged-in user, and finds nothing.
- A `synchronized` method that "protects" balances, while the bank runs three copies of the app.

## 3. How it works

### 3.1 Break it: request data in a singleton's field

A new teammate writes this statement service. It works perfectly when one person clicks:

```java
@Service
@RequiredArgsConstructor
public class StatementService {

    private final TransactionRepository transactionRepository;
    private Long currentAccountId;                      // BUG: shared by every request thread

    @Transactional(readOnly = true)
    public String buildStatement(Long accountId) {
        this.currentAccountId = accountId;
        List<Transaction> rows = transactionRepository.findByAccountIdOrderByCreatedAtDesc(currentAccountId);
        return format(rows);
    }
}
```

Now two requests arrive together, for accounts 1 and 2:

| Step | Thread A: account 1 | Thread B: account 2 | `currentAccountId` |
|---|---|---|---|
| 1 | sets it to 1 | | 1 |
| 2 | | sets it to 2 | 2 |
| 3 | loads transactions for **2** | | 2 |
| 4 | | loads transactions for 2 | 2 |

Customer 1 receives customer 2's transactions. There's no error and no log line; it only takes two requests at the same moment. It's the race from lesson [7.3](03-race-conditions-and-shared-data.md), on a field of a bean.

### 3.2 Fix it: keep request data in parameters and locals

```java
@Transactional(readOnly = true)
public String buildStatement(Long accountId) {                    // a parameter: this thread's own
    List<Transaction> rows = transactionRepository.findByAccountIdOrderByCreatedAtDesc(accountId);
    return format(rows);
}
```

Delete the field and use the parameter. Parameters and local variables live on each thread's own stack (lesson [7.1](01-what-a-thread-is.md)), so requests A and B can't see each other's `accountId`. The service now holds only a `final` repository, which makes it safe for any number of threads, platform or virtual.

### 3.3 What's safe in a singleton's field

| Field holds | Safe? | Why |
|---|---|---|
| Another bean, `final`, set in the constructor | Yes | Never changes; `final` fields are safely visible (lesson [7.5](05-volatile-and-visibility.md)) |
| An immutable value (`BankProperties`, `String`, `BigDecimal`) | Yes | Nobody can change it |
| A thread-safe helper (`JsonMapper`, `RestClient`, `DateTimeFormatter`) | Yes | Built to be shared |
| A `volatile` flag, an atomic counter, a `ConcurrentHashMap` | Yes, inside one process | Lessons 7.5, [7.6](06-atomic-classes.md) and 7.7 |
| Per-request data (`currentAccountId`, `currentAmount`) | **No** | Every request thread overwrites it |
| A `HashMap` or `ArrayList` that gets changed | **No** | Races and corruption |
| A non-thread-safe helper, like the old `SimpleDateFormat` | **No** | It keeps internal state while formatting |

The injected `EntityManager` and Spring Data repositories are shared too, but built for it. The `EntityManager` is a **shared proxy** that, on every call, finds the one belonging to the current thread's transaction.

### 3.4 Each request gets its own entity objects

When two requests load account ACC-1001, each transaction gets **its own** `Account` object (lesson [5.2](../05-data/02-jpa-hibernate-entities-relationships.md)), so there's no shared Java object to lock. The race is on the database row, and only the database sees every copy of the app. That's why balances are protected with database locking (lesson [8.3](../08-senior/03-concurrency-and-consistency.md)).

**Java locks protect memory inside one process. Database locks protect data shared by every process.** A `synchronized` `transfer` method would only make unrelated transfers in this copy wait for each other.

### 3.5 Thread-bound context, and why it stays behind

Spring keeps several per-request things in **`ThreadLocal`** variables, where each thread has its own separate value:

| What | Stored by | Lesson |
|---|---|---|
| The current transaction, its connection and persistence context | Spring's transaction support | [5.3](../05-data/03-transactions.md) |
| The logged-in user (`SecurityContextHolder`) | Spring Security | [6.2](../06-mid-level/02-spring-security-basics.md) |
| The current HTTP request (`RequestContextHolder`) | Spring MVC | [3.3](../03-fundamentals/03-controller-layer.md) |
| Values on every log line (the MDC, such as a trace id) | Logging | [8.7](../08-senior/07-observability.md) |

That's how every repository call in a request finds the same transaction: it asks for "the transaction of **this** thread". It's also why work moved to **another** thread (`@Async`, `supplyAsync`, your own pool) has no transaction, no logged-in user and no current request. The new thread's `ThreadLocal`s are empty.

### 3.6 `@Async`, in Part 7's words

```java
@Async
public CompletableFuture<Void> sendStatementReady(Long accountId, String email) {
    // runs on a pool thread (lesson 7.9), or a new virtual thread (lesson 7.11)
    // no caller transaction, no logged-in user: everything it needs arrives as parameters
    notifier.send(email, "Your statement for account " + accountId + " is ready");
    return CompletableFuture.completedFuture(null);    // lets the caller see errors (lesson 7.10)
}
```

- It goes through a proxy, so a call from inside the same class runs synchronously, on the caller's thread.
- A `void` method's exceptions stay on the worker thread. Returning a `CompletableFuture` lets the caller see the result or the error.
- **Pass what you need as parameters**: ids, the username, a small record. If context really must follow, a `TaskDecorator` can copy it onto the worker thread, but explicit parameters are easier to follow.

## 4. Banking example

**The rest of the code review.** The teammate's `StatementService` also formatted dates and remembered each account's last statement:

```java
private final SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd");   // BUG 1
private final Map<Long, String> lastStatement = new HashMap<>();                  // BUG 2
```

1. **`SimpleDateFormat` in a field.** This old JDK class keeps internal state while it formats, so two threads formatting at once can produce garbled dates. Fix: `DateTimeFormatter`, which is immutable and thread-safe.
2. **A `HashMap` changed by many threads.** Statements for different accounts are built at the same time, so entries get lost (lesson 7.7). Fix: drop it, or keep statements in the database or a cache.

The fixed `format`, with both fields gone:

```java
private static final DateTimeFormatter DATE =
        DateTimeFormatter.ofPattern("yyyy-MM-dd").withZone(ZoneOffset.UTC);   // immutable, thread-safe

private String format(List<Transaction> rows) {
    StringBuilder text = new StringBuilder();             // local: per thread
    for (Transaction row : rows) {
        text.append(DATE.format(row.getCreatedAt()))
            .append(' ').append(row.getType())
            .append(' ').append(row.getAmount())
            .append('\n');
    }
    return text.toString();                               // nothing remembered in a field
}
```

## 5. Common beginner mistakes

- **Per-request data in fields of a singleton.** Every request thread shares them. Use parameters and local variables.
- **Non-thread-safe helpers in fields**, like `SimpleDateFormat` or a `HashMap` that gets changed. Use `DateTimeFormatter`, `ConcurrentHashMap`, or immutable copies.
- **Expecting the transaction, the logged-in user or the request inside `@Async` or `supplyAsync` tasks.** They're thread-bound. Pass what you need as parameters.
- **Using `synchronized` to protect database data.** It slows this copy down and does nothing for the others. Use database locking (8.3).
- **Making beans `prototype` "to be thread-safe".** It hides the problem and costs object creation. Make singletons stateless instead.
- **Forgetting that virtual threads change none of this.** They're still threads sharing the same beans.

## 6. Interview corner

### Q1. Are Spring singleton beans thread-safe?
- **What it is:** Spring doesn't make them thread-safe. One instance is shared by every request thread, so it's safe only if it's stateless: its fields hold only `final` dependencies, immutable values or thread-safe helpers.
- **The goal:** Share one bean across all requests without races.
- **Banking example:** `StatementService` lost its `currentAccountId` field; the account id now travels as a parameter.

### Q2. What is thread-per-request?
- **What it is:** The web server handles each HTTP request on one thread from start to finish: a pooled platform thread from Tomcat, or a new virtual thread when they're enabled.
- **The goal:** Simple, step-by-step code per request, with many requests running at once.
- **Banking example:** A transfer runs the filters, `TransferController`, `TransferService` and the repository calls on one thread, so its transaction can be tied to that thread.

### Q3. Why doesn't an `@Async` method see the caller's transaction or security context?
- **What it is:** Spring stores them in `ThreadLocal`s on the caller's thread. The `@Async` method runs on another thread, whose `ThreadLocal`s are empty.
- **The goal:** Treat async work as independent: pass the data it needs, let it start its own transaction, or copy context with a `TaskDecorator`.
- **Banking example:** `sendStatementReady` receives the account id and email as parameters, instead of reading the logged-in user.

### Q4. Would you use `synchronized` to stop two withdrawals racing on the same account?
- **What it is:** No. Each request loads its own `Account` object, and the app runs as several processes, so a Java lock sees only part of the traffic.
- **The goal:** Protect shared data where every request meets: in the database.
- **Banking example:** Withdrawals lock the account row (or use a version check) inside the database transaction, as lesson 8.3 shows.

## 7. Quick recap

- Each request runs on one thread (pooled platform or virtual), and all of them share the same singleton beans.
- A field holding request data, like `currentAccountId`, leaks one customer's data into another's request; parameters and locals fix it.
- Singleton fields must be `final` dependencies, immutable values or thread-safe helpers.
- The transaction, security context and request live in `ThreadLocal`s, so they don't follow work to `@Async` or pool threads.
- Shared, changing state needs a home: the database for money (not `synchronized`), a cache for slow data, atomics and concurrent collections for per-process state.

## 8. Next up

That completes the Java concurrency foundation. Part 8 starts with the patterns that hold Spring itself together, several of which you've now seen running on many threads at once: [8.1 Design patterns inside Spring](../08-senior/01-design-patterns-in-spring.md). From there, [8.2](../08-senior/02-performance-pools-virtual-threads.md) tunes the pools and virtual threads from this part, and [8.3](../08-senior/03-concurrency-and-consistency.md) keeps balances correct across app copies.
