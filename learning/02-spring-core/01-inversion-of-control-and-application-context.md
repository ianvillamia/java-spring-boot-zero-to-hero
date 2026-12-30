# 2.1 Inversion of Control and the ApplicationContext

> Builds on: [1.2 Spring arrives in 2003](../01-history-and-why/02-spring-arrives-2003.md) — that lesson showed *why* Spring put plain Java objects and dependency injection at the center. This lesson shows *how* Spring actually does it.

## 1. What it is

**Inversion of Control (IoC)** means your code no longer creates the objects it needs. Something else creates them and hands them to your code.

Normally, the control flows like this: your class needs a helper, so your class calls `new Helper()`. Your class is in control.

With IoC, that control is turned around ("inverted"). Your class just says "I need a helper". A separate piece of software creates the helper and gives it to your class.

In Spring, that separate piece of software is called the **IoC container**. The main IoC container in Spring is the **`ApplicationContext`**.

- A **container** is a program that holds and manages other objects for you.
- The **`ApplicationContext`** is Spring's container. It creates your objects, connects them to each other, keeps them alive while the app runs, and cleans them up when the app stops.
- An object that the `ApplicationContext` creates and manages is called a **bean**. (A bean is just a normal Java object. The only special thing about it is that Spring manages it.)

So in short: **IoC is the idea. The `ApplicationContext` is the thing that makes the idea real.**

## 2. Why it matters

Think about the banking app. To move money between two accounts, we have a `TransferService`. It needs:

- an `AccountRepository` to load and save accounts,
- a `TransactionRepository` to save the history rows,
- a `FeeCalculator` to work out the fee.

Without IoC, `TransferService` would build these itself:

```java
public class TransferService {

    private final AccountRepository accountRepository = new JpaAccountRepository(/* a database connection? */);
    private final TransactionRepository transactionRepository = new JpaTransactionRepository(/* again? */);
    private final FeeCalculator feeCalculator = new StandardFeeCalculator();

    // ...
}
```

This causes real problems:

1. **`TransferService` has to know how to build everything.** It must know which repository class to use, how to get a database connection, and what settings to pass. That is not its job. Its job is moving money.
2. **Objects get duplicated.** If `AccountService` also does `new JpaAccountRepository(...)`, you now have two repositories, maybe with two database connection setups. Waste and confusion.
3. **Testing becomes hard.** In a unit test you want a fake repository that does not touch a real database. But the `new` is buried inside the class. You cannot swap it out.
4. **Changing one thing touches many files.** If you switch from `StandardFeeCalculator` to `PremiumFeeCalculator`, you must find every `new StandardFeeCalculator()` in the code.

With IoC, `TransferService` only *declares* what it needs. The container builds each needed object once, in the right order, and passes it in. Swapping a piece (for a test, or for a new version) happens in one place, not everywhere.

## 3. How it works

### 3.1 The core idea in plain Java first

Before Spring, let's do IoC "by hand" so the idea is clear.

Step 1: the class asks for its helpers through its constructor instead of creating them.

```java
public class TransferService {

    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final FeeCalculator feeCalculator;

    public TransferService(AccountRepository accountRepository,
                           TransactionRepository transactionRepository,
                           FeeCalculator feeCalculator) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.feeCalculator = feeCalculator;
    }
}
```

Step 2: somewhere else (for example in `main`), one piece of code builds everything and wires it together.

```java
AccountRepository accounts = ...;          // built once
TransactionRepository transactions = ...;  // built once
FeeCalculator fees = new StandardFeeCalculator();

TransferService transferService = new TransferService(accounts, transactions, fees);
AccountService accountService = new AccountService(accounts, transactions /* ... */);
```

Now `TransferService` no longer controls the creation of its helpers. The "wiring code" does. That is Inversion of Control. Passing the helpers in from outside is called **dependency injection** (a **dependency** is any object your class needs to do its work; **injection** means it is handed in from outside). Lesson 2.3 covers injection in depth.

The problem: in a real app there are hundreds of classes. Writing that wiring code by hand gets long, and you must keep the order right (build the repository *before* the service that needs it). Spring's `ApplicationContext` writes and runs that wiring for you.

### 3.2 What the ApplicationContext keeps track of

Inside the `ApplicationContext`, Spring keeps two main kinds of information:

1. **Bean definitions.** A **bean definition** is a recipe for a bean. It says: which class to create, which dependencies it needs, its **scope** (whether there is one shared copy or a new copy each time; see lesson 2.4), whether to create it early or lazily, and which setup and cleanup methods to call.
2. **The beans themselves.** Once a bean is created from its recipe, the container stores the finished object, usually under a name such as `transferService`, so it can hand out the same object again.

Think of it like a kitchen: first you collect all the recipes, then you cook the dishes. Spring does the same: first it collects all bean definitions, then it creates the beans.

### 3.3 What happens at startup, step by step

A Spring Boot app starts with a `main` method like this:

```java
package com.example.bank;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class BankApplication {

    public static void main(String[] args) {
        SpringApplication.run(BankApplication.class, args);
    }
}
```

When you run it, this is what happens behind the scenes (simplified, but in the right order):

1. **Prepare the environment.** Spring reads your settings: `application.yml`, environment variables, and command-line arguments. (Lesson 2.6 covers this.) The **environment** is Spring's view of all settings and active profiles.
2. **Create an empty `ApplicationContext`.** For a web app, Boot picks a web-ready kind of context that knows how to run an embedded web server.
3. **Collect bean definitions (the recipes).** Spring looks in three places:
   - **Component scanning.** Spring walks through the classes in the package of `BankApplication` (`com.example.bank`) and all packages below it (`com.example.bank.account`, `com.example.bank.transfer`, ...). Every class marked with `@Component`, `@Service`, `@Repository`, `@Controller`, or `@RestController` becomes a bean definition. (Lesson 2.2.)
   - **Configuration classes.** Classes marked `@Configuration` contain `@Bean` methods. Each `@Bean` method becomes a bean definition. (Lesson 2.2.)
   - **Auto-configuration.** Spring Boot adds its own ready-made definitions, for example a database connection pool, if the right libraries are present. (Lesson 2.5.)
4. **Let "definition editors" run.** Special beans called **`BeanFactoryPostProcessor`s** may adjust recipes before any bean is cooked. For example, one replaces placeholders like `${DB_PASSWORD}` with real values.
5. **Register "bean editors".** Special beans called **`BeanPostProcessor`s** are created early. They will get a chance to inspect or wrap every other bean after it is created. This is how features like `@Transactional` work (lesson 2.4 and lesson 6.1).
6. **Create the singleton beans.** For each recipe, Spring creates the object. If `TransferService` needs `AccountRepository`, Spring first makes sure `AccountRepository` exists, then calls the `TransferService` constructor with it. Spring works out this order for you by following the dependencies.
7. **Inject and initialize.** Dependencies are injected, setup methods (such as methods marked `@PostConstruct`) run, and bean post-processors may wrap the bean in a **proxy** (a stand-in object that adds extra behavior, like starting a database transaction, before calling the real object).
8. **Start the embedded web server.** In a web app, the embedded Tomcat server starts listening for HTTP requests.
9. **Ready.** Spring publishes an "application ready" event, and the app starts serving requests.

If anything goes wrong in steps 3 to 7 (a missing dependency, two candidates for the same type, a broken setting), **the app fails to start** with an error that names the problem. This is a big benefit: wiring mistakes show up at startup, not halfway through a customer's transfer.

### 3.4 Eager creation

By default, Spring creates its singleton beans (one shared copy each) **eagerly**, meaning during startup, not at first use. That's why startup takes a few seconds, and why a broken bean stops the app from starting at all. You can make a bean lazy with `@Lazy`, but eager creation is usually what you want, because it finds problems early.

### 3.5 BeanFactory vs ApplicationContext

You will sometimes hear about **`BeanFactory`**. It is the most basic Spring container interface: it can create beans and hand them out.

`ApplicationContext` **extends** `BeanFactory` and adds the features real apps need:

- the environment and profiles (lesson 2.6),
- events (one bean can publish an event and others can listen),
- loading files and resources,
- messages in several languages,
- automatic registration of bean post-processors and eager creation of singletons.

In practice you almost always use an `ApplicationContext`. In Spring Boot you never create it yourself: `SpringApplication.run(...)` creates it and returns it.

### 3.6 Getting a bean out of the context (and why you rarely should)

`SpringApplication.run` returns the context. You *can* ask it for a bean:

```java
var context = SpringApplication.run(BankApplication.class, args);
TransferService transferService = context.getBean(TransferService.class);
```

This is called **dependency lookup**: your code actively asks the container for an object. It works, but it ties your code to Spring and hides what a class needs. In normal application code, let Spring **inject** dependencies through constructors instead. Use `getBean` only in rare places, such as small experiments.

## 4. Banking example

Here is a small piece of the banking app, written the Spring way. Each class only says what it needs.

```java
package com.example.bank.transfer;

import com.example.bank.account.AccountRepository;
import com.example.bank.transaction.TransactionRepository;
import org.springframework.stereotype.Service;

@Service
public class TransferService {

    private final AccountRepository accountRepository;
    private final TransactionRepository transactionRepository;
    private final FeeCalculator feeCalculator;

    public TransferService(AccountRepository accountRepository,
                           TransactionRepository transactionRepository,
                           FeeCalculator feeCalculator) {
        this.accountRepository = accountRepository;
        this.transactionRepository = transactionRepository;
        this.feeCalculator = feeCalculator;
    }

    // transfer(TransferRequest request) comes later in the course
}
```

```java
package com.example.bank.transfer;

import java.math.BigDecimal;
import org.springframework.stereotype.Component;

@Component
public class StandardFeeCalculator implements FeeCalculator {

    @Override
    public BigDecimal calculateFee(BigDecimal amount) {
        return BigDecimal.ZERO; // standard customers pay no fee in this example
    }
}
```

```java
package com.example.bank.account;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AccountRepository extends JpaRepository<Account, Long> {
}
```

(`AccountRepository` is only an interface. Spring Data creates the real class behind it at startup. Lesson 5.2 explains how.)

What happens when the app starts:

1. Component scanning starts at `com.example.bank` and finds `TransferService` (marked `@Service`) and `StandardFeeCalculator` (marked `@Component`). Spring Data finds `AccountRepository` and `TransactionRepository`.
2. Spring makes a recipe for each.
3. When cooking `TransferService`, Spring sees the constructor needs three things. It creates (or reuses) the `AccountRepository` bean, the `TransactionRepository` bean, and the `StandardFeeCalculator` bean, then calls the constructor with them.
4. The same `AccountRepository` object is also given to `AccountService`. There is one shared copy, not one per service.

Notice what is **not** in `TransferService`: no `new`, no database setup, no choice of which fee calculator to use. The class only contains banking logic. If tomorrow the bank decides on a different fee calculator, `TransferService` does not change at all.

And in a unit test, you can build it by hand with fakes, without starting Spring:

```java
var service = new TransferService(fakeAccountRepository, fakeTransactionRepository, amount -> BigDecimal.ZERO);
```

## 5. Common beginner mistakes

1. **Calling `new` on a Spring-managed class.** If you write `new TransferService(...)` inside another service, that object is *not* a bean. Spring did not create it, so it gets no injection and no extra behavior such as `@Transactional`. Ask for it in the constructor instead.
2. **Thinking a bean is something special.** A bean is a plain Java object. The difference is only *who* creates it and manages its life.
3. **Putting classes outside the scanned package.** Component scanning starts at the package of `BankApplication`. A class in `com.example.other` (not below `com.example.bank`) is never found, and you get "no bean of type ... found" at startup.
4. **Using `context.getBean(...)` everywhere.** It hides dependencies and couples your code to Spring. Prefer constructor injection.
5. **Ignoring startup errors.** A failed start is Spring protecting you. Read the error: it usually names the missing bean and the class that needed it.

## 6. Interview corner

### Q1. What is Inversion of Control?
- **What it is:** A design idea where your classes stop creating their own dependencies. A container creates them and hands them in.
- **The goal:** Keep classes focused on their own job, avoid duplicate objects, and make it easy to swap parts (for tests or new versions).
- **Banking example:** `TransferService` doesn't call `new` for its `AccountRepository` or `FeeCalculator`. Spring creates them once and passes them into the `TransferService` constructor.

### Q2. What is the ApplicationContext?
- **What it is:** Spring's main IoC container. It holds bean definitions, creates beans, injects their dependencies, and manages their life from startup to shutdown.
- **The goal:** Do all the object wiring of a large app automatically and safely, and add services like configuration, events, and profiles.
- **Banking example:** At startup the context finds `AccountService`, `TransferService`, and `AccountController`, creates them in the right order, and gives the same `AccountRepository` to every service that needs it.

### Q3. What is the difference between BeanFactory and ApplicationContext?
- **What it is:** `BeanFactory` is the basic container interface that creates and returns beans. `ApplicationContext` extends it and adds the environment, profiles, events, resource loading, messages, and eager creation of singletons.
- **The goal:** `BeanFactory` is the minimal engine. `ApplicationContext` is the full-featured container real apps use.
- **Banking example:** The banking app uses profiles (`dev`, `prod`) and events (a `TransferCompletedEvent` later in the course). Both need an `ApplicationContext`, which Spring Boot creates for you.

### Q4. What happens when a Spring Boot app starts?
- **What it is:** Spring prepares settings, creates the context, collects bean definitions (scanning, `@Bean` methods, auto-configuration), creates and wires the beans, applies post-processors and proxies, starts the web server, and signals that it's ready.
- **The goal:** Have every object built, connected, and checked before the first request arrives.
- **Banking example:** If `TransferService` needs a `FeeCalculator` and none exists, the app fails at startup with a clear error, instead of failing during a customer's transfer.

## 7. Quick recap

- Inversion of Control means classes declare what they need; something else creates it.
- In Spring, the `ApplicationContext` is that "something else": the IoC container.
- At startup Spring collects bean definitions (recipes), then creates and wires the beans in dependency order.
- Wiring mistakes fail at startup, which is safer than failing in the middle of a request.
- `ApplicationContext` extends `BeanFactory` with the features real apps need.

## 8. Next up

The container manages beans, but how do you tell Spring *which* classes should be beans? Next: [2.2 Beans: @Component, @Bean, @Configuration](02-beans-component-bean-configuration.md).
