# 2.5 How auto-configuration decides what to create

> Builds on: [2.4 Bean scopes and lifecycle](04-bean-scopes-and-lifecycle.md) and [2.2 Beans](02-beans-component-bean-configuration.md) — you know how *your* beans are registered and created; now we see how Spring Boot registers beans *for* you.

## 1. What it is

**Auto-configuration** is Spring Boot's way of creating sensible beans for you, based on what it finds in your project.

It looks at three things:

1. **What's on the classpath.** The **classpath** is the list of all classes and libraries your app can use. Adding a library to your Maven `pom.xml` puts its classes on the classpath.
2. **What beans you already defined.** If you made your own version of a bean, Boot steps back and uses yours.
3. **What your settings say.** Values in `application.yml` can switch features on or off or tune them.

Each piece of auto-configuration is just a normal `@Configuration`-style class full of `@Bean` methods. The difference is that every one of them is guarded by **conditions**: rules like "only if this class exists" or "only if no bean of this type exists yet".

## 2. Why it matters

The banking app stores customers, accounts, and history rows in PostgreSQL. To talk to the database, a Spring app needs:

- a `DataSource` (an object that hands out database connections), usually backed by a **connection pool** (a set of ready-made, reusable database connections),
- an `EntityManagerFactory` (the JPA engine that turns rows into `Account` objects),
- a `PlatformTransactionManager` (the object that starts, commits, and rolls back database transactions),
- the Spring Data machinery that turns `AccountRepository` into a working class.

Before Spring Boot, you wrote all of those `@Bean` methods yourself, in every project, with the same settings each time. Auto-configuration writes them for you. You add a starter, give it a database URL, and the beans appear.

But "magic" is scary when it breaks. This lesson removes the magic: you'll see exactly how Boot decides, and how to check and override its decisions.

## 3. How it works

### 3.1 Starters put classes on the classpath

A **starter** is a Maven dependency that pulls in a group of libraries that work together. For example, adding `spring-boot-starter-data-jpa` brings in Hibernate (the JPA engine), HikariCP (the connection pool), Spring Data JPA, and Spring's JDBC support. The web starter, `spring-boot-starter-webmvc`, brings in Spring MVC and an embedded Tomcat server.

A starter doesn't create any beans by itself. It only **puts classes on the classpath**. That's what flips the conditions in the auto-configuration classes, as we'll see.

### 3.2 Where the auto-configuration list lives

Spring Boot's jars each contain a plain text file at:

```
META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports
```

Each line in it is the full name of one **auto-configuration class**. Spring Boot ships many of these: one for the data source, one for JPA, one for Jackson (JSON), one for the web server, and so on.

At startup, `@EnableAutoConfiguration` (which is part of `@SpringBootApplication`, see lesson 3.2) reads these files from every jar on the classpath. It gets a list of candidate classes. **Candidate** is the key word: being on the list doesn't mean the class is used. Each one still has to pass its conditions.

### 3.3 Conditions decide

Each auto-configuration class is marked with condition annotations. The most common ones:

| Condition | Passes when... |
|---|---|
| `@ConditionalOnClass(X.class)` | Class `X` is on the classpath (a library is present) |
| `@ConditionalOnMissingClass("...")` | A class is **not** on the classpath |
| `@ConditionalOnBean(X.class)` | A bean of type `X` already exists |
| `@ConditionalOnMissingBean(X.class)` | **No** bean of type `X` exists yet |
| `@ConditionalOnProperty(...)` | A setting in `application.yml` has a certain value |
| `@ConditionalOnWebApplication` | The app is a web application |

Here's a simplified sketch of what such a class looks like (not the exact Boot source):

```java
@AutoConfiguration
@ConditionalOnClass(DataSource.class)        // only if JDBC is on the classpath
public class SimplifiedDataSourceAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean(DataSource.class)  // only if you didn't make one
    public DataSource dataSource(/* settings from spring.datasource.* */) {
        // build a HikariCP pool using spring.datasource.url, username, password
    }
}
```

`@AutoConfiguration` marks a class as an auto-configuration class. It also lets Boot say "run me after that other auto-configuration", so they run in a sensible order (for example, JPA after the `DataSource`).

### 3.4 Your beans always win

Boot processes **your** configuration first: your component-scanned classes and your `@Configuration` classes. Only **after** that does it process auto-configuration.

So when Boot reaches `@ConditionalOnMissingBean(DataSource.class)`, it already knows whether you defined your own `DataSource`. If you did, the condition fails, and Boot's version is skipped. This is called **backing off**.

This design is what makes Boot both easy and flexible: you get defaults for free, and you replace any one of them just by defining a bean of the same type.

### 3.5 The whole decision, step by step

1. The app starts and `@EnableAutoConfiguration` loads the candidate list from all `AutoConfiguration.imports` files.
2. Boot first registers all of your own bean definitions.
3. For each candidate auto-configuration class, in order, Boot checks the class-level conditions. Mostly `@ConditionalOnClass`: "is the library even here?" If not, the whole class is skipped. This check is cheap, so most candidates are skipped quickly.
4. For classes that pass, Boot checks each `@Bean` method's own conditions, often `@ConditionalOnMissingBean`.
5. Beans that pass get bean definitions, just like yours.
6. Those beans are created and injected like any other bean (lessons 2.1 to 2.4).

### 3.6 Seeing the decisions: the condition evaluation report

You don't have to guess. Add this to `application.yml`:

```yaml
debug: true
```

(Or start the app with the `--debug` argument.) At startup, Boot prints a **condition evaluation report**. It lists each auto-configuration class and whether it matched, with the reason. A shortened, simplified excerpt might look like this:

```
Positive matches:
-----------------
   DataSourceAutoConfiguration matched:
      - @ConditionalOnClass found required classes 'javax.sql.DataSource', ...

Negative matches:
-----------------
   MongoDataAutoConfiguration:
      Did not match:
         - @ConditionalOnClass did not find required class '...MongoClient'
```

("Positive" means it was applied; "negative" means it was skipped and why. `javax.sql.DataSource` is part of the core JDK, so it keeps its old `javax` name. Only the Java EE packages moved to `jakarta`.)

Once Actuator is added (lesson 6.4), the same information is available at the `/actuator/conditions` endpoint.

### 3.7 Turning one off on purpose

If you never want a particular auto-configuration, you can exclude it:

```java
@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)
public class BankApplication { ... }
```

There is also a `spring.autoconfigure.exclude` setting that takes full class names. Excluding is rarely needed. Usually, defining your own bean (so Boot backs off) or changing a setting is the cleaner fix.

## 4. Banking example

Let's follow the database setup of the banking app from start to finish.

**Step 1: add the starters to `pom.xml`.** In plain words: add `spring-boot-starter-data-jpa` (JPA, Hibernate, HikariCP), and the PostgreSQL JDBC driver (`org.postgresql:postgresql`) as a runtime dependency.

**Step 2: give the connection details in `application.yml`:**

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/bank
    username: bank_app
    password: ${DB_PASSWORD}
```

(`${DB_PASSWORD}` means "read this value from an environment variable", so the password isn't in the file. Lesson 2.6 covers this.)

**Step 3: what Boot does at startup.**

1. The candidate list includes the data source, JPA, Spring Data JPA, and transaction auto-configurations.
2. **Data source:** "Is JDBC on the classpath?" Yes, the JPA starter brought it. "Has the app defined a `DataSource` bean?" No. So Boot creates a HikariCP connection pool using `spring.datasource.url`, `username`, and `password`.
3. **JPA (Hibernate):** "Is Hibernate on the classpath?" Yes. "Is there a `DataSource` bean?" Yes, from step 2. So Boot creates the `EntityManagerFactory`, which scans for `@Entity` classes like `Account`, `Customer`, and `Transaction`.
4. **Transactions:** Boot creates a JPA transaction manager, so `@Transactional` on `TransferService` will work (lesson 5.3).
5. **Spring Data JPA:** Boot turns on repository scanning. It finds `AccountRepository`, `CustomerRepository`, and `TransactionRepository` and creates a working implementation for each.
6. **Your services:** `AccountService` and `TransferService` ask for these repositories in their constructors and get them.

You wrote zero database `@Bean` methods.

**What if the URL is missing?** Boot still tries to create a `DataSource`. With no URL and no embedded database on the classpath, startup fails with a message like "Failed to configure a DataSource: 'url' attribute is not specified and no embedded datasource could be configured." The fix is to set `spring.datasource.url` (or activate the profile that sets it, see lesson 2.6).

**Overriding one default.** Back in lesson 2.2 we wrote our own `Clock` bean in `AppConfig`. The same idea applies to Boot's beans. If the bank needed a very special `DataSource` (say, built by a company library), you'd write:

```java
@Configuration
public class DatabaseConfig {

    @Bean
    public DataSource dataSource() {
        // build it your own way
    }
}
```

Boot's `@ConditionalOnMissingBean(DataSource.class)` now sees yours and backs off. Everything above it (JPA, repositories) still auto-configures, because it only needs *a* `DataSource`, and now it uses yours.

## 5. Common beginner mistakes

1. **Thinking a starter creates beans.** It only adds libraries. Auto-configuration classes, guarded by conditions, create the beans.
2. **Adding a starter "just in case".** Adding a library can switch on auto-configuration you didn't want. For example, the JPA starter makes Boot try to create a `DataSource`, and startup fails without a URL.
3. **Fighting auto-configuration with exclusions.** Usually the right move is a setting in `application.yml` or your own bean of the same type.
4. **Guessing instead of checking.** Turn on `debug: true` and read the report. It tells you exactly what matched and why.
5. **Defining a bean and expecting Boot's version too.** When you define your own bean of the same type, Boot's usually disappears (it backs off). That's by design.

## 6. Interview corner

### Q1. How does Spring Boot auto-configuration work?
- **What it is:** Boot reads a list of auto-configuration classes from `META-INF/spring/...AutoConfiguration.imports` files. Each class is guarded by conditions (on classes, beans, and properties). Only classes and `@Bean` methods whose conditions pass create beans.
- **The goal:** Give sensible defaults for common setups, while letting the app replace anything.
- **Banking example:** Because the JPA starter and PostgreSQL driver are present and `spring.datasource.url` is set, Boot creates a HikariCP pool, a JPA `EntityManagerFactory`, a transaction manager, and the `AccountRepository` implementation.

### Q2. What does @ConditionalOnMissingBean do, and why is it important?
- **What it is:** A condition that only creates a bean if no bean of that type exists yet. Boot processes your configuration first, so your beans are seen before its own.
- **The goal:** Let your beans override Boot's defaults without any extra settings. Boot "backs off".
- **Banking example:** If the bank defines its own `DataSource` bean, Boot's default pool isn't created, but JPA and the repositories still work on top of the bank's `DataSource`.

### Q3. How do you find out why a bean was or wasn't auto-configured?
- **What it is:** The condition evaluation report, turned on with `debug: true` or `--debug`, or the Actuator `/actuator/conditions` endpoint.
- **The goal:** Replace guessing with facts: each auto-configuration is listed with the conditions that matched or failed.
- **Banking example:** If repositories aren't being created, the report shows whether the JPA auto-configuration matched, and if not, which class or bean was missing.

### Q4. What is a starter?
- **What it is:** A Maven dependency that bundles a set of libraries that work together, with versions that are known to fit.
- **The goal:** Add a whole feature with one dependency, and let its presence trigger the matching auto-configuration.
- **Banking example:** `spring-boot-starter-webmvc` gives the banking app Spring MVC and embedded Tomcat, so `AccountController` can serve `/api/accounts` without any server setup.

## 7. Quick recap

- Auto-configuration classes are ordinary configuration classes guarded by conditions.
- Starters add libraries to the classpath; that flips `@ConditionalOnClass` conditions.
- Your beans are processed first, so `@ConditionalOnMissingBean` lets them win.
- `debug: true` prints a report of what matched and why.
- Prefer settings or your own beans over excluding auto-configurations.

## 8. Next up

Auto-configuration reads settings like `spring.datasource.url`. Where do those settings come from, and how do they change between your laptop and production? Next: [2.6 Profiles and configuration](06-profiles-and-configuration.md).
