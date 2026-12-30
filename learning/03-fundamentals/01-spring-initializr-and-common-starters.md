# 3.1 Spring Initializr and common starters

> Builds on: [1.3 Spring Boot arrives in 2014](../01-history-and-why/03-spring-boot-arrives-2014.md) and [2.5 How auto-configuration decides what to create](../02-spring-core/05-how-auto-configuration-works.md). Part 1 introduced starters and Part 2 showed how a starter on the classpath makes auto-configuration create beans. This lesson starts Part 3 with the practical side: how you create a new Spring Boot project, and which starters most projects use.

## 1. What it is

Two things meet you on the first day of every Spring Boot project:

- **Spring Initializr** is a website run by the Spring team at **start.spring.io**. You fill in a short form, pick the dependencies you need, click **Generate**, and download a zip with a ready-to-open Spring Boot project.
- **Starters** are the dependencies whose names begin with `spring-boot-starter-`. A **starter** is one dependency that brings in a curated bundle of libraries that are known to work together. Those libraries landing on the classpath is also what makes Spring Boot's auto-configuration switch on the matching features (lesson 2.5).

A **dependency** is a library your project uses, listed in the build file (`pom.xml` for Maven). In short: Spring Initializr writes your first `pom.xml`, and the starters are the most important lines in it.

## 2. Why it matters

Before Spring Boot, starting a project meant doing everything by hand: creating the folder layout, writing the build file, and choosing a version of Spring MVC, Tomcat, Jackson, Hibernate, the validator, and every test library. Each of those had to work with all the others. Picking one wrong version often showed up only when the app ran, as a `ClassNotFoundException` or `NoSuchMethodError` (lesson [E.2](../extra/02-what-is-a-classpath.md)).

Spring Initializr and starters remove that work:

1. **A working project in a minute.** The zip already builds, starts, and passes its one test.
2. **The same layout everywhere.** Every Spring Boot project you join has the same folders and files, so you know where things go from day one.
3. **No version picking.** You list starters without version numbers. Spring Boot chooses versions that were tested together.
4. **Adding a feature is one dependency.** Need validation, security, or health checks? Add one starter.

Interviewers often ask what a starter is and why a Spring Boot `pom.xml` has so few version numbers. This lesson answers both.

## 3. How it works

### 3.1 The fields that matter on start.spring.io

The form looks long, but only a few fields really matter. Here is what to pick for the banking app:

| Field | What to pick | Why |
|---|---|---|
| **Project** | Maven | The build tool. Gradle works too; only the build file is different ([E.1](../extra/01-build-tools-and-config.md)). This course uses Maven. |
| **Language** | Java | Kotlin and Groovy also run on Spring Boot, but this course is Java. |
| **Spring Boot** | The newest stable version (4.x) | Skip versions marked `SNAPSHOT`, `M` (milestone) or `RC` (release candidate). They are not finished. |
| **Group** | `com.example` | Your organization's domain name, reversed. It is the start of every package name. |
| **Artifact** | `bank` | The project's short name. It becomes the folder name and the jar name, like `bank-0.0.1-SNAPSHOT.jar`. |
| **Package name** | `com.example.bank` | Filled in from Group + Artifact. This is the **base package**, where the main class goes (lesson 3.2). |
| **Packaging** | Jar | The app carries its own embedded Tomcat and runs with `java -jar`. War is only for deploying into a separately installed server. |
| **Configuration** | YAML | Gives you `application.yml`. The default, Properties, gives `application.properties`. Both hold the same settings; this course uses YAML. |
| **Java** | 21 | The long-term support version this course uses. Spring Boot 4 needs at least Java 17. |

**Name** and **Description** can stay as they are. Initializr builds the main class name from **Name**: `bank` becomes `BankApplication`.

On the right side, **Add dependencies** opens a search box. It shows friendly names, not artifact ids: "Spring Web" adds the web starter, "Validation" adds the validation starter, "PostgreSQL Driver" adds the PostgreSQL driver. **Explore** shows the generated files before you download them.

You don't have to open the website: IntelliJ IDEA and VS Code (with the Spring Boot extension) show the same form inside the editor and call start.spring.io for you.

### 3.2 What the zip gives you

Unzip it and you get a complete, small project:

```
bank/
├── pom.xml                              <- what the app is made of: parent, Java version, starters
├── mvnw, mvnw.cmd, .mvn/                <- the Maven wrapper: builds without installing Maven (E.1)
├── HELP.md                              <- links to guides; safe to delete
├── .gitignore
└── src/
    ├── main/
    │   ├── java/com/example/bank/
    │   │   └── BankApplication.java     <- the main class, in the base package (3.2)
    │   └── resources/
    │       └── application.yml          <- the app's settings (2.6), almost empty at first
    └── test/
        └── java/com/example/bank/
            └── BankApplicationTests.java <- one test: does the app start?
```

- **`pom.xml`** (or `build.gradle` for Gradle) lists the starters you picked, plus a test starter, and the Spring Boot plugin that builds the runnable jar.
- **`src/main/java`** holds your code. It starts with only the main class.
- **`src/main/resources/application.yml`** holds settings such as the port and the database URL. It starts with only the app's name, `spring.application.name: bank`.
- **`src/test/java`** holds your tests. It starts with one:

```java
@SpringBootTest
class BankApplicationTests {

    @Test
    void contextLoads() {
    }
}
```

The test looks empty, but `@SpringBootTest` starts the whole app. If any bean can't be created, the test fails. It is the cheapest check that the app still starts (lesson [9.13](../09-testing/13-integration-tests-springboottest.md)).

For a map of every file in the project, see [E.3](../extra/03-project-files-map.md).

### 3.3 What a starter really is

A starter is a tiny jar with almost no code. Its only job is to list other dependencies. When you add one starter, Maven downloads everything it lists, and everything those libraries need in turn. These are called **transitive dependencies**: dependencies of your dependencies.

A starter does two jobs for you:

1. **One curated bundle.** The libraries inside are chosen to work together, at versions picked by Spring Boot.
2. **The trigger for auto-configuration.** The starter itself configures nothing. It only puts classes on the classpath. Auto-configuration then notices them (`@ConditionalOnClass`, lesson 2.5) and creates the standard beans: a Tomcat server, a JSON converter, a database connection pool.

Official starters are named `spring-boot-starter-*`. Starters from other projects put their own name first, like SpringDoc's `springdoc-openapi-starter-webmvc-ui` (lesson [4.4](../04-common-libraries/04-springdoc-openapi.md)).

### 3.4 Cheat sheet: the starters most projects use

| Starter | What you get | Add it when |
|---|---|---|
| `spring-boot-starter-web` (named `spring-boot-starter-webmvc` in Spring Boot 4) | Spring MVC for REST controllers, embedded Tomcat, and Jackson for JSON | You build a REST API. Almost every project. |
| `spring-boot-starter-data-jpa` | Hibernate (the JPA engine), Spring Data repositories, and the HikariCP connection pool | You store data in a relational database (Part 5). |
| `spring-boot-starter-validation` | Hibernate Validator, which runs `@Valid`, `@NotBlank`, `@Positive` and the other constraints | You check request bodies (lesson 3.7). The web starter doesn't include it. |
| `spring-boot-starter-security` | Spring Security: authentication (who are you?) and authorization (what may you do?) | You need logins and roles (lesson [6.2](../06-mid-level/02-spring-security-basics.md)). As soon as you add it, every endpoint asks for a login. |
| `spring-boot-starter-actuator` | Production endpoints under `/actuator`: health checks, metrics, and more | You run the app in production. Only `/actuator/health` is reachable over HTTP by default (lesson [6.4](../06-mid-level/04-logging-and-actuator.md)). |
| `spring-boot-starter-test` | JUnit 5, Mockito, AssertJ, and Spring Test | Always, with `test` scope, so it is used only by tests and never ends up in the jar (lesson [6.3](../06-mid-level/03-testing.md)). |

In Spring Boot 4, each technology also has a matching test starter for its test helpers, such as `spring-boot-starter-webmvc-test` for `@WebMvcTest` (lesson [6.3](../06-mid-level/03-testing.md)).

### 3.5 Database drivers are not starters

A **JDBC driver** is the library that lets Java talk to one specific database. It isn't a starter, but you almost always add one next to `spring-boot-starter-data-jpa`:

- **PostgreSQL**: `org.postgresql:postgresql`, the database the banking app uses.
- **H2**: `com.h2database:h2`, a small database that runs in memory, inside your app. It is handy for a quick demo, but it is not PostgreSQL, so the course tests against the real database (lesson [6.3](../06-mid-level/03-testing.md)).

Drivers get the `runtime` scope: your code only uses JPA, so the driver is needed when the app runs, not when it compiles. With the JPA starter, a driver, and a database URL in `application.yml`, auto-configuration creates the `DataSource` for you (lesson 2.5).

### 3.6 How starters stay version-aligned

A generated `pom.xml` starts with a **parent**:

```xml
<parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version><!-- the Boot 4 version you use --></version>
</parent>
```

`spring-boot-starter-parent` brings in Spring Boot's **BOM** (bill of materials): one long list of libraries, each with a version that was tested with this Spring Boot version (lesson [E.2](../extra/02-what-is-a-classpath.md)). Because of it:

- You write **no `<version>`** on starters, the PostgreSQL driver, H2, Jackson, or any other library on the list. Maven fills in the version from the BOM.
- **Upgrading is one change.** Change the parent's version, and every starter and library moves together to a new set that was tested together.
- A library that **isn't** on the list, like MapStruct (lesson [4.2](../04-common-libraries/02-mapstruct.md)), still needs its version written by hand.

A Gradle build gets the same list from Spring Boot's Gradle plugin and the dependency-management plugin, so it works the same way.

## 4. Banking example

To start the banking app, fill in the form as in section 3.1 (Maven, Java, Spring Boot 4, `com.example`, `bank`, Jar, YAML, Java 21) and add these dependencies: **Spring Web**, **Spring Data JPA**, **Validation**, and **PostgreSQL Driver**. Security and Actuator come later, in Part 6.

The dependencies in the generated `pom.xml` look like this (trimmed):

```xml
<properties>
    <java.version>21</java.version>
</properties>

<dependencies>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-webmvc</artifactId>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-data-jpa</artifactId>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-validation</artifactId>
    </dependency>
    <dependency>
        <groupId>org.postgresql</groupId>
        <artifactId>postgresql</artifactId>
        <scope>runtime</scope>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-test</artifactId>
        <scope>test</scope>
    </dependency>
</dependencies>
```

Notice that there isn't a single version number. The parent supplies all of them.

Each line gives the bank something specific:

1. **The web starter** starts Tomcat on port 8080 and lets `AccountController` turn JSON into `CreateAccountRequest` and `AccountResponse` back into JSON.
2. **The JPA starter** gives `AccountRepository` its database code and a connection pool to PostgreSQL.
3. **The validation starter** makes `@NotNull` and `@Positive` on the request records actually get checked.
4. **The PostgreSQL driver** lets the connection pool talk to the bank's database.
5. **The test starter** gives the bank's tests JUnit, Mockito, and AssertJ.

Now run the generated project with `./mvnw spring-boot:run`. The first start fails:

```
Failed to configure a DataSource: 'url' attribute is not specified
```

That's expected, and it shows the starter idea at work. The JPA starter and the driver are on the classpath, so auto-configuration tries to connect to a database, but nobody has said which one yet. Add the connection to `application.yml`, with the password coming from an environment variable (lesson [2.6](../02-spring-core/06-profiles-and-configuration.md)):

```yaml
spring:
  application:
    name: bank
  datasource:
    url: jdbc:postgresql://localhost:5432/bank
    username: bank
    password: ${DB_PASSWORD}
```

Start it again and the log ends with `Started BankApplication`. The project is ready, and the next lessons fill it with the bank's classes.

Later, when Part 6 adds health checks, the change is one more dependency with no version: `spring-boot-starter-actuator`. After a restart, `GET /actuator/health` answers.

## 5. Common beginner mistakes

- **Picking a `SNAPSHOT`, milestone (`M`) or release-candidate (`RC`) version.** They change or break without warning. Pick the newest version without a suffix.
- **Choosing War packaging "to be safe".** A War needs a separately installed server. A Spring Boot app brings its own Tomcat, so Jar is the right choice.
- **Writing a `<version>` on a starter or a driver.** It can pull in a version that doesn't match the rest of Spring Boot's tested set. Leave it out, and let the parent decide.
- **Adding every starter "just in case".** Each starter switches on auto-configuration. The JPA starter with no database configured stops the app from starting, and the security starter puts a login in front of every endpoint. Add a starter when you need its feature.
- **Expecting the web starter to include validation.** It doesn't. Add `spring-boot-starter-validation` yourself, or `@Valid` and `@NotBlank` won't work.
- **Deleting the generated `contextLoads` test because it's empty.** It's the quickest check that the app can still start.

## 6. Interview corner

### Q1. What is Spring Initializr?
- **What it is:** The Spring team's project generator at start.spring.io (also built into IntelliJ IDEA and VS Code).
- **The goal:** Create a correct, ready-to-run Spring Boot project in seconds: build file, folder layout, main class, settings file, and one test, with aligned versions.
- **Banking example:** Maven, Java 21, `com.example` / `bank`, Jar, plus Spring Web, Spring Data JPA, Validation, and the PostgreSQL driver gives the bank's starting project, with `BankApplication` in `com.example.bank`.

### Q2. What is a Spring Boot starter?
- **What it is:** One dependency that brings in a curated bundle of libraries that work together, at versions chosen by Spring Boot.
- **The goal:** Replace a long list of hand-picked libraries with one line, and put the classes on the classpath that switch on the matching auto-configuration.
- **Banking example:** `spring-boot-starter-webmvc` alone gives the bank Spring MVC, embedded Tomcat, and Jackson, so `AccountController` can serve `/api/accounts`.

### Q3. Why does a Spring Boot `pom.xml` have so few version numbers?
- **What it is:** `spring-boot-starter-parent` brings in Spring Boot's BOM, a tested list of matching library versions.
- **The goal:** Every starter and managed library uses versions that were tested together, and upgrading Spring Boot upgrades them all in one change.
- **Banking example:** The bank lists the web, JPA, and validation starters and the PostgreSQL driver with no `<version>`. Only a library Boot doesn't manage, like MapStruct, needs one.

### Q4. Which starters would you pick for a typical REST API backed by PostgreSQL?
- **What it is:** The web starter, the JPA starter, the validation starter, the PostgreSQL driver, and the test starter; later security and Actuator.
- **The goal:** Have exactly the features the app needs, and nothing that switches on unwanted auto-configuration.
- **Banking example:** That's the list the bank starts with. Security and Actuator are added in Part 6, when logins and health checks are needed.

## 7. Quick recap

- Spring Initializr (start.spring.io) generates a ready-to-run project from a few choices: Maven, Java, a stable Spring Boot version, Group and Artifact (which make the package name `com.example.bank`), Jar, YAML, and Java 21.
- The zip gives you `pom.xml`, the Maven wrapper, `src/main/java` with the main class, `src/main/resources/application.yml`, and `src/test/java` with one "does it start?" test.
- A starter is one dependency for a curated bundle of compatible libraries. Its classes on the classpath trigger auto-configuration.
- The usual starters: web (`webmvc` in Boot 4), data-jpa, validation, security, actuator, and test. A database driver such as PostgreSQL or H2 goes next to them, with `runtime` scope.
- `spring-boot-starter-parent` brings in Spring Boot's BOM, so starters and drivers need no version and move together when you upgrade.

## 8. Next up

The project is generated, and it already contains one class: `BankApplication`. [3.2 The main class and @SpringBootApplication](02-main-class-and-springbootapplication.md) explains what that small class does and how it starts everything the starters brought in.
