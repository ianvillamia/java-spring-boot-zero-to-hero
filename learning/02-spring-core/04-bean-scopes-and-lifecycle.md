# 2.4 Bean scopes and lifecycle

> Builds on: [2.3 Dependency injection](03-dependency-injection.md) — beans are injected into each other; now we look at how many copies of each bean exist, and what happens to a bean from birth to shutdown.

## 1. What it is

A bean's **scope** decides **how many copies** of it Spring creates and **how long each copy lives**.

A bean's **lifecycle** is the list of steps a bean goes through: created, filled with dependencies, set up, used, and finally cleaned up when the app shuts down.

The main scopes:

| Scope | How many copies | Lives for |
|---|---|---|
| `singleton` (the default) | One per `ApplicationContext` | The whole time the app runs |
| `prototype` | A new one every time it's requested | Until your code drops it; Spring doesn't track it after handing it out |
| `request` | One per HTTP request | One HTTP request |
| `session` | One per user session | One HTTP session |
| `application` | One per web application | The whole servlet context |
| `websocket` | One per WebSocket session | One WebSocket session |

The last four are **web scopes**: they only exist in web apps.

## 2. Why it matters

Almost every bean in the banking app is a **singleton**: one `TransferService`, one `AccountService`, one `AccountController`, all shared by every request.

That's efficient. But it creates a danger. Many customers use the app at the same time. Each HTTP request runs on its own **thread** (a separate line of work that runs at the same time as others). If 50 transfers happen at once, 50 threads run *the same* `TransferService` object at the same time.

If that shared object stores per-request data in a field, threads overwrite each other's data. In a bank, that can mean one customer's transfer amount leaking into another customer's transfer. Understanding scopes is how you avoid that.

The lifecycle matters too. Some beans must do setup before they're used (load settings, check a connection) and cleanup when the app stops (close files, finish work). Spring gives you clear hooks for both.

## 3. How it works

### 3.1 Singleton: one shared copy

Singleton is the default. You don't write anything:

```java
@Service
public class TransferService { ... } // singleton
```

Behind the scenes:

1. At startup, Spring creates `TransferService` once.
2. It stores that object in an internal map of finished singletons, under the name `transferService`.
3. Every time any other bean needs a `TransferService`, Spring hands out that same object.

Note: Spring's "singleton" means **one per container**, not "one per JVM" like the classic Singleton design pattern.

### 3.2 Why singletons must be stateless

**Stateless** means the object keeps no per-request data in its fields. Its fields only hold other beans (and settings), which never change after startup.

Here is a broken `TransferService`:

```java
@Service
public class TransferService {

    private BigDecimal currentAmount; // BUG: shared by every request

    public TransferResponse transfer(TransferRequest request) {
        this.currentAmount = request.amount();
        // ... some work ...
        // another thread may have changed currentAmount by now!
        // withdraw currentAmount from the source account ...
    }
}
```

What goes wrong, step by step:

1. Request 1 (transfer 100.00) sets `currentAmount = 100.00`.
2. Before request 1 finishes, request 2 (transfer 5,000.00) runs on another thread and sets `currentAmount = 5000.00`.
3. Request 1 continues and withdraws `currentAmount`, which is now 5,000.00. Wrong amount, wrong account.

This bug is hard to find, because it only happens under load, when requests overlap.

The fix: keep per-request data in **local variables** and **method parameters**. Each thread has its own copies of those.

```java
public TransferResponse transfer(TransferRequest request) {
    BigDecimal amount = request.amount(); // local: safe, each thread has its own
    // ...
}
```

Rule: **in a singleton, fields hold dependencies; method calls hold data.**

### 3.3 Prototype: a new copy each time

Sometimes you *want* an object with its own state. Building a monthly statement is a good example: you add lines one by one, then produce the result. That builder holds state, so it can't be a shared singleton.

```java
package com.example.bank.statement;

import org.springframework.context.annotation.Scope;
import org.springframework.stereotype.Component;

@Component
@Scope("prototype")
public class StatementBuilder {

    private final List<String> lines = new ArrayList<>();

    public StatementBuilder addLine(String line) {
        lines.add(line);
        return this;
    }

    public String build() {
        return String.join("\n", lines);
    }
}
```

Behind the scenes:

1. Spring keeps the recipe for `StatementBuilder`, but does **not** store a finished object.
2. Each time someone asks the container for a `StatementBuilder`, Spring creates a brand new one, injects it, runs its setup, and hands it over.
3. After that, Spring forgets about it. **Spring does not call cleanup methods (`@PreDestroy`) on prototype beans.** If one holds a resource, your code must release it.

### 3.4 The trap: a prototype inside a singleton

Here's a classic mistake:

```java
@Service
public class StatementService {

    private final StatementBuilder statementBuilder; // injected ONCE

    public StatementService(StatementBuilder statementBuilder) {
        this.statementBuilder = statementBuilder;
    }
}
```

`StatementService` is a singleton, so its constructor runs **once**. Spring creates one `StatementBuilder` for it at that moment, and that's it. Every statement then reuses the same builder, and lines from one customer's statement pile up in the next. The prototype scope is silently lost.

The fix is to ask for a **new** builder each time you need one. `ObjectProvider` is Spring's tool for this. It's a small factory: you inject it once, then call `getObject()` whenever you want a fresh bean.

```java
package com.example.bank.statement;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

@Service
public class StatementService {

    private final ObjectProvider<StatementBuilder> statementBuilders;

    public StatementService(ObjectProvider<StatementBuilder> statementBuilders) {
        this.statementBuilders = statementBuilders;
    }

    public String buildMonthlyStatement(Long accountId) {
        StatementBuilder builder = statementBuilders.getObject(); // a new one every call
        builder.addLine("Statement for account " + accountId);
        // ... add one line per Transaction row ...
        return builder.build();
    }
}
```

Each call to `getObject()` makes Spring create a fresh `StatementBuilder`.

### 3.5 Web scopes in one paragraph

A `request`-scoped bean lives for one HTTP request; a `session`-scoped bean lives for one user session. To inject one into a singleton (like a controller), Spring injects a **scoped proxy**: a stand-in object that, on every method call, finds the real bean for the *current* request and forwards the call. You turn this on with `@Scope(value = "request", proxyMode = ScopedProxyMode.TARGET_CLASS)` or the shortcut `@RequestScope`. REST APIs like our banking app are usually **stateless** (each request carries everything it needs), so web scopes are rare in practice.

### 3.6 The lifecycle, step by step

Here is everything that happens to a singleton bean, in order:

1. **Instantiate.** Spring calls the constructor. With constructor injection, dependencies arrive right here.
2. **Populate.** Spring does any setter or field injection.
3. **Aware callbacks.** If the bean implements special "Aware" interfaces (like `BeanNameAware` or `ApplicationContextAware`), Spring calls them to tell the bean its name or give it the context. You rarely need these.
4. **Bean post-processors, "before" step.** Every `BeanPostProcessor` (a special bean that can inspect or change every other bean) gets a look at the bean before setup.
5. **Initialization (setup).** Spring calls your setup method. The usual way is a method annotated with `@PostConstruct` (from `jakarta.annotation`). Other options exist: implementing `InitializingBean.afterPropertiesSet()`, or `@Bean(initMethod = "...")`.
6. **Bean post-processors, "after" step.** Post-processors get a second look. **This is where proxies are created.** If the bean has `@Transactional`, `@Cacheable`, or `@Async` methods, a post-processor wraps it in a proxy here. From now on, other beans get the **proxy**, not the raw object. (Lessons 5.3 and 6.1 explain proxies in depth.)
7. **Ready.** The bean is stored and handed out for injection. It serves requests for as long as the app runs.
8. **Destruction (cleanup).** When the app shuts down and the context closes, Spring calls cleanup methods on singletons: a method annotated with `@PreDestroy`, then `DisposableBean.destroy()` or a `@Bean(destroyMethod = "...")` if present.

Why is setup separate from the constructor? Because at step 5 the bean is fully injected, including any setter or field injection, and you're in a safe spot to use everything. The bean is also not yet wrapped in a proxy, so it's still the raw object.

## 4. Banking example

`NotificationService` sends "transfer done" messages to customers. It's a singleton, it uses the lifecycle hooks to log when it's ready and to finish cleanly, and it keeps no per-request state.

```java
package com.example.bank.notification;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.math.BigDecimal;
import java.time.Clock;
import org.springframework.stereotype.Service;

@Service
public class NotificationService {

    private final Clock clock;

    public NotificationService(Clock clock) {   // step 1: instantiate + inject
        this.clock = clock;
    }

    @PostConstruct
    void start() {                              // step 5: setup
        // e.g. check that the email provider settings are present
        System.out.println("NotificationService ready at " + clock.instant());
    }

    public void notifyTransferDone(Long customerId, BigDecimal amount) {
        // all data comes from parameters: safe for many threads at once
    }

    @PreDestroy
    void stop() {                               // step 8: cleanup on shutdown
        // e.g. flush any messages that are still waiting
        System.out.println("NotificationService shutting down");
    }
}
```

(We print with `System.out` here only because logging is covered later, in lesson 6.4.)

And here's how the banking app's beans use scopes:

| Bean | Scope | Why |
|---|---|---|
| `AccountService`, `TransferService`, `CustomerService` | singleton | Stateless business logic, shared safely |
| `AccountController`, `TransferController` | singleton | Stateless HTTP handlers |
| `AccountRepository`, `TransactionRepository` | singleton | Stateless gateways to the database |
| `Clock` (from `AppConfig`) | singleton | One shared clock |
| `StatementBuilder` | prototype | Holds lines for one statement; must not be shared |

## 5. Common beginner mistakes

1. **Storing request data in a singleton's fields.** The most dangerous mistake on this page. Use local variables and parameters.
2. **Injecting a prototype into a singleton and expecting new copies.** You get one copy, forever. Use `ObjectProvider<T>` and call `getObject()` each time.
3. **Expecting `@PreDestroy` on prototype beans.** Spring doesn't call it. Clean up yourself.
4. **Doing heavy work in the constructor.** Keep the constructor for storing dependencies. Do setup in `@PostConstruct`.
5. **Importing the wrong `@PostConstruct`.** Use `jakarta.annotation.PostConstruct`. The old `javax.annotation` version is from before the Jakarta rename (lesson 1.4).
6. **Making everything prototype "to be safe".** It costs object creation on every request and loses Spring's cleanup. Stateless singletons are the right default.

## 6. Interview corner

### Q1. What is the default bean scope, and is it thread-safe?
- **What it is:** The default scope is singleton: one shared object per container. Spring doesn't make it thread-safe for you; it's safe only if you keep it stateless.
- **The goal:** Share one efficient object across all requests, without each request paying to create it.
- **Banking example:** One `TransferService` handles all transfers at once. It's safe because the amount and account ids live in method parameters and local variables, never in fields.

### Q2. What happens if you inject a prototype bean into a singleton?
- **What it is:** The prototype is created once, when the singleton is created, and then reused forever. The "new copy each time" behavior is lost.
- **The goal:** Know the trap and fix it with `ObjectProvider` (or a scoped proxy), so each use gets a fresh object.
- **Banking example:** `StatementService` injects `ObjectProvider<StatementBuilder>` and calls `getObject()` per statement, so lines from one account's statement never mix with another's.

### Q3. Describe the bean lifecycle.
- **What it is:** Constructor and injection, Aware callbacks, post-processors "before", `@PostConstruct`, post-processors "after" (where proxies are made), ready for use, then `@PreDestroy` at shutdown.
- **The goal:** Give you safe places for setup and cleanup, and give Spring a place to add features like transactions through proxies.
- **Banking example:** `NotificationService` checks its settings in `@PostConstruct` and finishes waiting messages in `@PreDestroy`. `TransferService` gets wrapped in a transaction proxy in the "after" step, because of `@Transactional`.

## 7. Quick recap

- Scope = how many copies of a bean exist and how long they live; the default is singleton.
- Singletons are shared by all threads, so keep them stateless.
- Prototype gives a new object per request to the container; use `ObjectProvider` to get fresh ones inside a singleton.
- Lifecycle: create, inject, `@PostConstruct`, proxy wrapping, use, `@PreDestroy`.
- Proxies (for `@Transactional`, `@Cacheable`, `@Async`) are created in the post-processor "after" step.

## 8. Next up

So far, all the beans have been ours. But a Boot app also has many beans you never wrote, like the database connection pool. Next: [2.5 How auto-configuration decides what to create](05-how-auto-configuration-works.md).
