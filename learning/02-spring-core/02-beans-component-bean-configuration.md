# 2.2 Beans: @Component, @Bean, @Configuration

> Builds on: [2.1 Inversion of Control and the ApplicationContext](01-inversion-of-control-and-application-context.md) — the container creates and manages beans; now we see how you tell it which beans to create.

## 1. What it is

A **bean** is a Java object that Spring creates, stores, and manages inside the `ApplicationContext`.

There are two main ways to tell Spring "please make this a bean":

1. **Put an annotation on the class.** Mark the class with `@Component` (or one of its special versions: `@Service`, `@Repository`, `@Controller`, `@RestController`). Spring finds the class during **component scanning** (Spring searching your packages for marked classes) and creates an object of it.
2. **Write a `@Bean` method inside a `@Configuration` class.** You write a method that creates the object yourself and returns it. Spring calls the method once and keeps the result as a bean.

An **annotation** is a label that starts with `@` (like `@Service`). It does nothing on its own. Some other code, here Spring, reads it and acts on it.

## 2. Why it matters

The banking app has many objects that should exist exactly once and be shared:

- `AccountService`, `TransferService`, `CustomerService` (the business logic),
- `AccountController` (the HTTP entry point),
- `AccountNumberGenerator` (creates numbers like `ACC-1001`),
- a `java.time.Clock` (tells the current time, so we can stamp `createdAt` fields and control time in tests).

Spring needs to know about every one of them, or it cannot inject them into other classes. Without a clear way to register beans, you would be back to writing all the wiring code by hand.

There is also a practical split:

- **Your own classes** (like `AccountService`): you can put an annotation on them. Easy.
- **Classes from other libraries** (like `java.time.Clock`): you can't edit their source code to add `@Component`. You need another way to register them. That's what `@Bean` is for.

## 3. How it works

### 3.1 @Component and component scanning

```java
package com.example.bank.account;

import org.springframework.stereotype.Component;

@Component
public class AccountNumberGenerator {

    public String nextNumber() {
        // simplified; a real version would use a database sequence
        return "ACC-" + (1000 + (int) (Math.random() * 9000));
    }
}
```

Step by step:

1. At startup, Spring starts scanning in the package of the main class, `com.example.bank`, and every package below it.
2. It reads each class file and checks for `@Component` (or an annotation that is itself marked with `@Component`).
3. It finds `AccountNumberGenerator`, so it creates a **bean definition** (a recipe) for it.
4. The bean gets a default name: the class name with a small first letter, `accountNumberGenerator`.
5. Later, Spring calls the constructor, stores the object, and injects it wherever it's needed.

### 3.2 The stereotype annotations

Spring has a few special versions of `@Component`. They are called **stereotype annotations** because they label the *role* a class plays.

| Annotation | Use it on | Extra behavior |
|---|---|---|
| `@Component` | A general helper class | None. Just "make this a bean". |
| `@Service` | A class with business logic (`AccountService`, `TransferService`) | None today. It documents the role. |
| `@Repository` | A class that talks to the database | Spring translates database-specific errors into Spring's own `DataAccessException` family. |
| `@Controller` | A web controller that returns web pages (views) | Spring treats it as a web handler. |
| `@RestController` | A web controller that returns data (JSON) | `@Controller` + `@ResponseBody`: return values become the HTTP response body. |

All of them are picked up by component scanning, because each one is marked with `@Component` inside its own definition. Choosing the right one makes the code easier to read: anyone opening `TransferService` sees `@Service` and knows it holds business rules.

(Our `AccountRepository` is an interface that extends `JpaRepository`. It doesn't need `@Repository`, because Spring Data finds and registers these interfaces on its own. Lesson 5.2 covers that.)

### 3.3 @Configuration and @Bean

Some objects can't carry an annotation because they come from libraries. `java.time.Clock` is part of the JDK. We still want it as a bean, so every class uses the same clock.

```java
package com.example.bank.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class AppConfig {

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}
```

Step by step:

1. Component scanning finds `AppConfig` (because `@Configuration` is also marked with `@Component`).
2. Spring sees it is a **configuration class**: a class whose job is to define beans.
3. For each method marked `@Bean`, Spring creates a bean definition. The bean's name is the method name (`clock`). Its type is the method's return type (`Clock`).
4. When the bean is needed, Spring calls `clock()` once, takes the returned object, and stores it.
5. Any class that asks for a `Clock` in its constructor now gets this one.

Why a `Clock` bean is useful in a bank: `Account` creation, `Transaction` history rows, and `TransferResponse.completedAt` all need "now". If every class calls `Instant.now()` directly, tests can't control time. If they all use the injected `Clock`, a test can pass `Clock.fixed(...)` and get a known, repeatable time.

### 3.4 Why @Configuration classes are special (proxying)

Sometimes one `@Bean` method calls another:

```java
@Configuration
public class AppConfig {

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    public StatementService statementService() {
        return new StatementService(clock()); // calls clock() directly
    }
}
```

(In the real banking app, `StatementService` is simply marked `@Service`. Here it's built with `@Bean` only to show the mechanism.)

In plain Java, calling `clock()` twice would create two different `Clock` objects. But beans are supposed to be shared, one copy each. So how does Spring keep that promise?

Here's what happens behind the scenes:

1. At startup, Spring does not use your `AppConfig` class as it is. It creates a **subclass** of it at runtime, using a library called **CGLIB** (a tool that generates new Java classes while the program runs).
2. This generated subclass **overrides** every `@Bean` method.
3. When `statementService()` calls `clock()`, it actually calls the overridden version.
4. The overridden `clock()` first checks: "Is there already a `clock` bean in the container?" If yes, it returns that one. If no, it calls your original method, stores the result, and returns it.
5. Result: `clock()` runs only once, and everybody shares the same `Clock`.

This is the default behavior of `@Configuration`. Its setting is called `proxyBeanMethods`, and it is `true` by default. A **proxy** is a stand-in object that sits in front of the real one and can add extra behavior. You'll see proxies again for `@Transactional` (lesson 5.3) and in depth in lesson 6.1.

If you put a `@Bean` method inside a plain `@Component` class instead of a `@Configuration` class, there is no such subclass. Calling one `@Bean` method from another then creates a new object each time. This is called "lite mode". The safer habit is to ask for the dependency as a method parameter, which works in both modes:

```java
@Bean
public StatementService statementService(Clock clock) {
    return new StatementService(clock);
}
```

Spring sees the parameter, finds the `Clock` bean, and passes it in.

### 3.5 Which one should I use?

| Situation | Use |
|---|---|
| Your own class, one obvious way to create it | `@Component` / `@Service` / `@Repository` / `@RestController` on the class |
| A class from a library (JDK, third party) | `@Bean` method in a `@Configuration` class |
| Creating the object needs some logic or settings | `@Bean` method |
| You need two differently set-up objects of the same class | Two `@Bean` methods with different names |

A simple rule: **annotate your own classes, use `@Bean` for everything else.**

## 4. Banking example

Here are the banking app's beans so far, and how each one is registered:

```java
package com.example.bank.account;

import java.time.Clock;
import org.springframework.stereotype.Service;

@Service
public class AccountService {

    private final AccountRepository accountRepository;
    private final AccountNumberGenerator accountNumberGenerator;
    private final Clock clock;

    public AccountService(AccountRepository accountRepository,
                          AccountNumberGenerator accountNumberGenerator,
                          Clock clock) {
        this.accountRepository = accountRepository;
        this.accountNumberGenerator = accountNumberGenerator;
        this.clock = clock;
    }

    // openAccount(...), getAccount(...), deposit(...), withdraw(...) come later
}
```

```java
package com.example.bank.account;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/accounts")
public class AccountController {

    private final AccountService accountService;

    public AccountController(AccountService accountService) {
        this.accountService = accountService;
    }

    // endpoints come in lesson 3.3
}
```

What Spring builds at startup:

| Bean name | Type | How it was registered |
|---|---|---|
| `accountController` | `AccountController` | `@RestController` on the class |
| `accountService` | `AccountService` | `@Service` on the class |
| `accountNumberGenerator` | `AccountNumberGenerator` | `@Component` on the class |
| `accountRepository` | `AccountRepository` | Spring Data (interface extends `JpaRepository`) |
| `appConfig` | `AppConfig` | `@Configuration` on the class |
| `clock` | `Clock` | `@Bean` method in `AppConfig` |

And the order Spring creates them in:

1. `AccountController` needs `AccountService`, so Spring builds `AccountService` first.
2. `AccountService` needs `AccountRepository`, `AccountNumberGenerator`, and `Clock`, so those come first.
3. `Clock` comes from `AppConfig.clock()`, so Spring creates `AppConfig` and calls that method.
4. Then `AccountService` is created, then `AccountController`.

You didn't write any of this order. Spring figured it out from the constructors.

## 5. Common beginner mistakes

1. **Forgetting the annotation.** A class without `@Component` (or a stereotype), and without a `@Bean` method, is not a bean. Spring will report that no bean of that type exists.
2. **Putting `@Component` on classes that hold data.** Entities like `Account` and records like `TransferRequest` are *not* beans. They are data, created per request or loaded from the database. Only services, controllers, repositories, and helpers should be beans.
3. **Registering the same class twice.** Putting `@Service` on a class *and* also writing a `@Bean` method for it gives you two beans of the same type. Injection then fails with "expected single matching bean but found 2".
4. **Calling `@Bean` methods from a `@Component` class.** Without `@Configuration`, there is no proxy, so each call creates a new object. Use `@Configuration`, or take the dependency as a method parameter.
5. **Making `@Configuration` classes or `@Bean` methods `final`.** Spring creates a subclass to proxy them. A final class or method can't be overridden, so this breaks.

## 6. Interview corner

### Q1. What is the difference between @Component and @Bean?
- **What it is:** `@Component` goes on a class, and Spring creates the object through scanning. `@Bean` goes on a method in a configuration class, and you write the code that creates the object.
- **The goal:** `@Component` is the quick way for your own classes. `@Bean` lets you register classes you can't annotate, or objects that need special setup.
- **Banking example:** `AccountNumberGenerator` is our own class, so it has `@Component`. `java.time.Clock` comes from the JDK, so `AppConfig` registers it with a `@Bean` method.

### Q2. What's the difference between @Component, @Service, @Repository and @Controller?
- **What it is:** They are all `@Component` underneath. `@Service` marks business logic, `@Repository` marks data access and adds translation of database errors, `@Controller`/`@RestController` mark web handlers.
- **The goal:** Make the role of each class obvious, and turn on small role-specific behaviors.
- **Banking example:** `TransferService` is a `@Service`, `AccountController` is a `@RestController` returning JSON, and database errors from a repository class marked `@Repository` arrive as Spring's `DataAccessException` types.

### Q3. Why does @Configuration create a proxy?
- **What it is:** Spring generates a CGLIB subclass of each `@Configuration` class. It overrides the `@Bean` methods so that calling one returns the existing bean instead of creating a new object.
- **The goal:** Keep the "one shared copy" promise even when `@Bean` methods call each other.
- **Banking example:** If `statementService()` calls `clock()` inside `AppConfig`, it gets the same `Clock` bean every other class uses, not a second clock.

## 7. Quick recap

- A bean is a plain Java object that Spring creates and manages.
- `@Component` and its stereotypes (`@Service`, `@Repository`, `@Controller`, `@RestController`) register your own classes through component scanning.
- `@Bean` methods inside a `@Configuration` class register objects you build yourself, like a `Clock`.
- `@Configuration` classes are proxied so `@Bean` methods return shared beans, even when they call each other.
- Data classes (entities, requests, responses) are not beans.

## 8. Next up

Now Spring knows which beans exist. Next we look at how beans receive each other, and why the constructor is the best way: [2.3 Dependency injection](03-dependency-injection.md).
