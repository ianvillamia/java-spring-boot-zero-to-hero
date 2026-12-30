# Java Spring Boot: Zero to Hero

This is a beginner-friendly course that explains how Spring Boot works and why it is built the way it is.
It starts with the history and the core ideas, covers how Java threads and concurrency really work, and ends with
senior topics like data consistency, microservices, messaging, observability, and containers. Four final parts go
deeper into testing, give a reference of the annotations you'll use most, teach secure coding by attacking and
fixing the Notes API, and teach performance testing, ending with two production incidents led from alert to proof.

It is a **concepts** course. There is no project to build step by step. Short code snippets appear wherever
they make an idea clearer.

## Who it is for

- You know basic Java (classes, interfaces, methods, collections).
- You are new to Spring, or you have used it without really knowing what happens behind the scenes.
- You want to grow toward a senior level, one plain-language step at a time.

## Versions used

- Spring Boot 4 / Spring Framework 7
- Java 21
- `jakarta.*` packages (not the old `javax.*`)
- `application.yml` for configuration

## How to use this course

1. Open [OUTLINE.md](OUTLINE.md). It lists every lesson in order and is where you track your progress.
2. Read the lessons in order. Each one builds on the ones before it.
3. When you finish a lesson, change its `[ ]` to `[x]` in OUTLINE.md.
4. If you meet a word you don't know, look it up in [GLOSSARY.md](GLOSSARY.md).

Every lesson has the same shape:

1. **What it is**: the idea in plain words.
2. **Why it matters**: the problem it fixes in the banking app.
3. **How it works**: the deep explanation, step by step.
4. **Banking example**: the idea applied to the banking app.
5. **Common beginner mistakes**: what to watch out for.
6. **Interview corner**: likely interview questions. Each answer gives what it is, the goal, and a short banking example.
7. **Quick recap**: the key points in a few bullets.
8. **Next up**: how this lesson leads into the next one (only when they really connect).

## The banking app used throughout

Every example in the course uses the same simple banking app. It grows as the course goes on: later lessons
reuse and extend the classes from earlier lessons instead of starting over.

The app can:

- create **customers**
- open **accounts** for a customer
- **deposit** money into an account and **withdraw** money from it
- **transfer** money between two accounts
- show an account's **transaction history**

The main pieces you will meet again and again:

| Feature | Main classes |
|---|---|
| Customers | `Customer`, `CustomerController`, `CustomerService`, `CustomerRepository` |
| Accounts | `Account`, `AccountController`, `AccountService`, `AccountRepository`, `AccountResponse` |
| History | `Transaction`, `TransactionService`, `TransactionRepository`, `TransactionResponse` |
| Transfers | `TransferController`, `TransferService`, `TransferRequest`, `TransferResponse` |
| Shared | `GlobalExceptionHandler`, `BankProperties`, `BankApplication` (the main class) |

All code lives under the base package `com.example.bank`. Each feature has its own folder
(`customer`, `account`, `transaction`, `transfer`, and so on). Lesson 3.9 explains why.

## Course map

| Part | Topic |
|---|---|
| 1 | History and why: life before Spring, Spring, Spring Boot, and where things stand today |
| 2 | Spring core: IoC, beans, dependency injection, scopes, auto-configuration, configuration |
| 3 | Fundamentals: Spring Initializr and common starters, the main class, the controller, service, and repository layers, DTOs, validation, error handling, package structure, and how they all connect |
| 4 | Everyday Spring Boot Tools: Lombok vs Java records, MapStruct, Jackson JSON gotchas, and SpringDoc OpenAPI with Swagger UI, each tried on the Notes app |
| 5 | Data: a day-to-day SQL crash course (tables and keys, queries, joins, transactions, indexes), then JPA and Hibernate with the `ddl-auto` flow and enterprise mappings, transactions, N+1 and lazy loading, Flyway |
| 6 | Mid-level: AOP and proxies, security, testing, Actuator, caching, async and scheduling |
| 7 | Java concurrency: threads, race conditions, locks, `volatile`, atomic classes, `HashMap` vs `ConcurrentHashMap`, thread-safe collections, thread pools, `CompletableFuture`, virtual threads, concurrency in Spring |
| 8 | Senior: design patterns, performance, data consistency, architecture, and one hands-on Notes system built with Spring Cloud, Kafka, observability, Docker and Kubernetes |
| 9 | Testing in depth: the test pyramid, JUnit 5, Arrange-Act-Assert, AssertJ, edge cases, parameterized tests, Mockito, `@WebMvcTest`, `@DataJpaTest`, `@SpringBootTest`, Testcontainers, test data, what makes a good test |
| 10 | Common annotations: how annotations really work (`@Target`, `@Retention`, compile time vs runtime, how Spring scans and proxies them), writing your own method-timing annotation end to end, and an everyday annotations cheat sheet, all on the Notes app |
| 11 | Secure coding: four everyday security habits, then the Notes API attacked with curl and fixed one mistake at a time: leftover endpoints, secrets and Actuator, ownership checks (IDOR), mass assignment, SQL injection, login limits and token expiry, SSRF, safe errors, logs and headers, and dependency checks |
| 12 | Performance and lead scenarios: what performance testing is (latency, throughput, p95 and p99, smoke, load, stress, spike and soak tests), load testing the Notes app with k6, finding the bottleneck with metrics, traces, `pg_stat_statements`, `EXPLAIN (ANALYZE, BUFFERS)`, `pg_stat_activity`, `pg_locks` and `jstack`, then two incidents at a fictional bank, led from the first alert to the proof |

**Track your progress in [OUTLINE.md](OUTLINE.md).**

## Extra

Optional lessons outside the main path. Read them whenever they're useful.

| Lesson | Topic |
|---|---|
| [E.1 Build tools and config files](extra/01-build-tools-and-config.md) | Maven vs Gradle, and how build files differ from `application.properties` |
| [E.2 What is a classpath](extra/02-what-is-a-classpath.md) | What the classpath is, where libraries live, versions, and how Spring Boot uses it |
| [E.3 A map of the files in a Spring Boot project](extra/03-project-files-map.md) | Every file in a project (`application.yml`, `gradle.properties`, wrappers, `.gitignore`, and more): what it is and when to edit it |
