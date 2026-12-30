# 1.4 Where things stand today

> Builds on: [1.3 Spring Boot arrives in 2014](03-spring-boot-arrives-2014.md) — Boot's core ideas stayed the same; the versions, Java baseline, and package names changed.

## 1. What it is

This lesson is a map of the current Spring world, so you know which versions to use and why old tutorials sometimes don't compile anymore.

The short version:

- **Spring Boot 3** (November 2022) moved to Java 17 and renamed `javax.*` packages to `jakarta.*`.
- **Spring Boot 4** (November 2025), built on **Spring Framework 7**, is the current major version.
- This course uses **Spring Boot 4, Spring Framework 7, and Java 21**.

A **major version** is the first number in a version, like the 4 in "4.0". A new major version is allowed to make breaking changes. A **breaking change** is a change that can stop old code from compiling or working without edits.

## 2. Why it matters

When you learn Spring, you will read blog posts, Stack Overflow answers, and old code at work. Many of them were written for Boot 2 or earlier. If you copy them into a Boot 4 project, you will hit problems like:

- `import javax.persistence.Entity;` doesn't compile, because it's `jakarta.persistence.Entity` now.
- `@MockBean` doesn't exist anymore in tests.
- A starter has a new name.

Knowing the timeline lets you spot old code quickly and translate it. For our banking app, it means every entity, validation rule, and test in this course uses the modern names from day one.

## 3. How it works

### A quick timeline

| Year | Release | What changed (the big points) |
|---|---|---|
| 2014 | Spring Boot 1.0 (April) | Starters, auto-configuration, embedded server |
| 2018 | Spring Boot 2.0 (March) | Built on Spring Framework 5; Java 8 minimum |
| 2022 | Spring Boot 3.0 (November) | Built on Spring Framework 6; Java 17 minimum; `javax.*` to `jakarta.*` |
| 2025 | Spring Boot 4.0 (November) | Built on Spring Framework 7; Jakarta EE 11; Jackson 3; smaller modules |

### Java versions: 17 and 21

Java itself releases a new version every six months. Some versions are **LTS** (Long-Term Support) versions, which get updates and fixes for many years. Companies usually pick LTS versions for real systems.

- **Java 17** is an LTS version. It is the **minimum** Java version for Spring Boot 3, and Boot 4 keeps Java 17 as its minimum too. The **minimum** (also called the **baseline**) is the oldest Java version a framework supports.
- **Java 21** is a newer LTS version. Boot 4 supports it, and it is what this course uses.

Why Java 21 for this course? It brings features we use throughout:

- **Records**: short classes for data, like `record TransferRequest(Long fromAccountId, Long toAccountId, BigDecimal amount)`. Java writes the constructor, getters, `equals`, `hashCode`, and `toString` for you. (Records arrived before Java 21, but they're a key part of modern Java.)
- **Virtual threads**: very lightweight threads that let a server handle many waiting requests cheaply. They became a final feature in Java 21. You'll study them in [8.2](../08-senior/02-performance-pools-virtual-threads.md).

### javax to jakarta: what happened and why

This is the change that confuses beginners the most, so let's go slowly.

**Step 1: the old names.** For many years, the enterprise Java standards (Java EE) lived in packages starting with `javax`. For example:

- `javax.persistence` for database entities (JPA),
- `javax.validation` for validation rules,
- `javax.servlet` for web requests.

**Step 2: Java EE changes home.** In 2017, Oracle moved Java EE to the **Eclipse Foundation**, a non-profit organization that runs many open-source projects. There, it was renamed **Jakarta EE**.

**Step 3: the name problem.** Under the agreement, the `javax` package names could not be evolved by the new owners. To keep improving the standards, the packages needed a new name.

**Step 4: the rename.** Jakarta EE 9 (2020) renamed the packages from `javax.*` to `jakarta.*`. The classes stayed mostly the same. Only the package part of the name changed.

**Step 5: Spring follows.** Spring Framework 6 and Spring Boot 3 (2022) moved to Jakarta EE. From then on, Spring apps must use `jakarta.*` imports.

What this looks like in code:

```java
// Old (Boot 2 and earlier) - won't compile in Boot 3 or 4
import javax.persistence.Entity;
import javax.validation.constraints.NotNull;
import javax.annotation.PostConstruct;

// New (Boot 3 and 4)
import jakarta.persistence.Entity;
import jakarta.validation.constraints.NotNull;
import jakarta.annotation.PostConstruct;
```

**An important detail: not every `javax` package changed.** Only the Java EE ones did. Packages that are part of the normal JDK (the Java you install) stay `javax`. For example, `javax.sql.DataSource` and `javax.crypto` are part of standard Java, not Java EE, so they keep their old names. The rule: if it came from the enterprise standards (persistence, validation, servlet, annotations like `@PostConstruct`), it's `jakarta` now.

### What Spring Boot 4 and Spring Framework 7 bring

Spring Boot 4 and Spring Framework 7 were released in November 2025. The main points:

1. **Jakarta EE 11 baseline.** Boot 4 is built on the newer Jakarta EE 11 standards. That includes Servlet 6.1 (web requests), Jakarta Persistence 3.2 (database entities), and Jakarta Validation 3.1 (validation rules). It also moves to **Hibernate ORM 7** (the database library behind JPA) and **Tomcat 11** (the embedded server).

2. **Jackson 3 by default.** **Jackson** is the library that turns Java objects into JSON and back. Boot 4 uses Jackson 3, whose Java package is `tools.jackson.*`. The annotations you use most, like `@JsonProperty`, keep their old package `com.fasterxml.jackson.annotation`. You'll learn Jackson in [4.3](../04-common-libraries/03-jackson.md).

3. **Smaller, focused modules and starters.** Boot's code was split into smaller modules, each focused on one technology. Starters became more focused too. For example, the web starter is now `spring-boot-starter-webmvc`. The old name `spring-boot-starter-web` is **deprecated**, which means it still exists for now but you should stop using it because it will be removed later.

4. **New test annotations for mocks.** In tests, the old `@MockBean` and `@SpyBean` were removed. Use `@MockitoBean` and `@MockitoSpyBean` instead. A **mock** is a fake object used in tests. You'll use these in [6.3](../06-mid-level/03-testing.md).

5. **Null-safety annotations.** Spring uses **JSpecify** annotations to mark which values may be `null`. This helps tools warn you about possible `NullPointerException` bugs before you run the code.

6. **Built-in resilience.** Spring Framework 7 adds `@Retryable` (try a failing call again) and `@ConcurrencyLimit` (limit how many calls run at the same time). You turn them on with `@EnableResilientMethods`.

7. **Built-in API versioning.** Spring Framework 7 adds support for having several versions of the same API, for example `v1` and `v2` of an endpoint.

You don't need to understand all of these yet. They will come up when they matter.

### The versions this course uses

| Thing | Version used in this course |
|---|---|
| Spring Boot | 4 |
| Spring Framework | 7 |
| Java | 21 |
| Enterprise packages | `jakarta.*` |
| Config file | `application.yml` |
| Build tool | Maven |
| Database | PostgreSQL |

## 4. Banking example

Here is how the version changes show up in the banking app.

The `Account` entity uses `jakarta.persistence`:

```java
package com.example.bank.account;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "accounts")
public class Account {

    @Id
    private Long id;

    // more fields come in later lessons
}
```

Validation on a request uses `jakarta.validation`. A `DepositRequest` is a Java record:

```java
package com.example.bank.account.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;

public record DepositRequest(@NotNull @Positive BigDecimal amount) {
}
```

The web dependency uses the Boot 4 starter name:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-webmvc</artifactId>
</dependency>
```

And if you ever find an old tutorial that writes this for the bank's account entity:

```java
import javax.persistence.Entity;   // old
```

you now know to change it to:

```java
import jakarta.persistence.Entity; // current
```

### A checklist for reading old code

When you copy something from an older source into the bank, check:

1. **Imports**: `javax.persistence`, `javax.validation`, `javax.servlet`, `javax.annotation.PostConstruct` become `jakarta.*`.
2. **Config file style**: this course uses `application.yml`. If a tutorial uses `application.properties` with `spring.datasource.url=...`, the same key in YAML is nested under `spring:` and `datasource:`.
3. **Test mocks**: `@MockBean` becomes `@MockitoBean`.
4. **Starter names**: `spring-boot-starter-web` becomes `spring-boot-starter-webmvc`.

## 5. Common beginner mistakes

- **Mixing `javax` and `jakarta` imports.** If your IDE suggests `javax.persistence.Entity`, it's coming from an old library on your classpath. In Boot 3 and 4, use `jakarta`. Mixed imports lead to confusing errors, like an entity that Hibernate simply ignores.
- **Changing every `javax` to `jakarta`.** `javax.sql.DataSource` and `javax.crypto` are part of standard Java and did not change.
- **Following Boot 2 tutorials without noticing.** Signs of old content: `javax.*` imports, `WebSecurityConfigurerAdapter` in security code, `@MockBean` in tests. Translate before copying.
- **Using an older Java than the minimum.** Boot 3 and Boot 4 need at least Java 17. This course uses Java 21.
- **Thinking a new major version means relearning everything.** The core ideas from [1.2](02-spring-arrives-2003.md) and [1.3](03-spring-boot-arrives-2014.md), beans, dependency injection, starters, auto-configuration, haven't changed.

## 6. Interview corner

### Q1. Why did Spring Boot 3 change `javax` to `jakarta`?

- **What it is:** Java EE moved to the Eclipse Foundation and became Jakarta EE. Since the `javax` names couldn't be evolved there, Jakarta EE 9 renamed the packages to `jakarta.*`, and Spring Boot 3 adopted it.
- **The goal:** Let the enterprise Java standards keep evolving under their new home.
- **Banking example:** The `Account` entity imports `jakarta.persistence.Entity` instead of `javax.persistence.Entity`, and `DepositRequest` uses `jakarta.validation.constraints.Positive`.

### Q2. What are the main changes in Spring Boot 4?

- **What it is:** Boot 4 (with Spring Framework 7) moves to Jakarta EE 11, Hibernate 7, Tomcat 11, and Jackson 3; splits Boot into smaller modules and focused starters; replaces `@MockBean` with `@MockitoBean`; and adds JSpecify null-safety, built-in retry and concurrency limits, and API versioning.
- **The goal:** Keep Spring current with the latest standards, make apps leaner, and build common needs into the framework.
- **Banking example:** The bank uses `spring-boot-starter-webmvc`, its JSON goes through Jackson 3, and `AccountControllerTest` uses `@MockitoBean` for a fake `AccountService`.

### Q3. Which Java version should a new Spring Boot 4 app use?

- **What it is:** Boot 4 requires at least Java 17 and supports newer versions. Teams usually pick an LTS release.
- **The goal:** Get long-term support and modern language features.
- **Banking example:** The bank uses Java 21 so it can use records for `TransferRequest` and `AccountResponse`, and virtual threads to handle many requests waiting on the database.

## 7. Quick recap

- Spring Boot 3 (2022) moved to Java 17 and `jakarta.*`; Spring Boot 4 with Spring Framework 7 (2025) is current.
- `javax` became `jakarta` because Java EE moved to the Eclipse Foundation as Jakarta EE; JDK packages like `javax.sql` did not change.
- Boot 4 brings Jakarta EE 11, Hibernate 7, Tomcat 11, Jackson 3, smaller modules and starters, and `@MockitoBean`.
- This course uses Boot 4, Spring Framework 7, Java 21, `jakarta.*` imports, and `application.yml`.

## 8. Next up

Now that you know the history and the versions, start with the heart of Spring: how it creates and manages your objects. [2.1 Inversion of Control and the ApplicationContext](../02-spring-core/01-inversion-of-control-and-application-context.md).
