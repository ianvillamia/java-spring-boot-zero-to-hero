# E.2 What is a classpath

> Builds on: [E.1 Build tools and config files](01-build-tools-and-config.md). Maven and Gradle download your libraries. This lesson explains how Java actually finds them, and your own code, when the app runs.

## Contents

1. What it is
2. Why it matters
3. How it works
4. Banking example
5. Common beginner mistakes
6. Interview corner
7. Quick recap

## 1. What it is

The **classpath** is the **list of locations** that Java searches to find classes and resources when it compiles or runs your app.

- Each location is a **folder** or a **`.jar` file**.
- The classpath is **not a folder itself**. It is a list of addresses that points to folders and jars.
- When your code uses `AccountService`, Spring, or the PostgreSQL driver, Java looks through the list until it finds the matching `.class` file.

**Picture it as a Markdown file of links.** The file doesn't hold the code. It only points to where the code lives:

```markdown
# Classpath
1. target/classes                      <- your own compiled code
2. (your resources)                    <- application.properties, schema.sql
3. ~/.m2/.../spring-core-6.2.1.jar     <- Spring
4. ~/.m2/.../postgresql-42.7.4.jar     <- database driver
```

Java reads the list from top to bottom and uses the **first** place that has the class it needs.

## 2. Why it matters

- If a class is not on the classpath, Java can't use it. You get `ClassNotFoundException` or `NoClassDefFoundError`.
- Spring Boot **auto-configuration** checks the classpath to decide what to set up for you.
- **Component scanning** searches the classpath for your `@Service`, `@Controller`, and other components.
- Spring finds `application.properties` because it is **on the classpath**.

## 3. How it works

### 3.1 What is on the classpath in a Spring Boot app

| Entry | Where it comes from | Example |
|---|---|---|
| Your compiled code | `target/classes` (Maven) or `build/classes/java/main` (Gradle) | `AccountService.class` |
| Your resources | Copied from `src/main/resources` | `application.properties` |
| Library jars | Downloaded by Maven or Gradle into a shared cache | `spring-core-6.2.1.jar` |

### 3.2 Where the libraries really live

Java libraries are **not copied into your project**. They sit in one shared cache on your computer:

- Maven: `~/.m2/repository`
- Gradle: `~/.gradle/caches`

`target/` and `build/` hold **your own** compiled code and resources, not the libraries.

### 3.3 Who builds the list

- **In the old days**, you wrote it by hand. Entries are separated by `:` on Mac and Linux (`;` on Windows):

  ```bash
  java -cp target/classes:lib/spring-core.jar:lib/postgresql.jar com.bank.BankApplication
  ```

- **Today**, Maven or Gradle builds the list for you from `pom.xml` / `build.gradle`. You rarely touch it.

### 3.4 Versions: many in the cache, one on the classpath

Every library has three parts, called its **coordinates**: `groupId : artifactId : version`, for example `org.postgresql : postgresql : 42.7.4`.

- The cache keeps **each version in its own folder**, side by side, so project A can use 42.7.3 while project B uses 42.7.4.
- The classpath gets **only one version per library**.
- When two libraries want different versions of the same thing, the build tool picks one:
  - **Maven:** the version nearest to your project wins.
  - **Gradle:** the highest version wins.
- If the wrong one wins, you can get `NoSuchMethodError` at runtime ("dependency hell").
- Spring Boot ships a tested list of matching versions (a **BOM**, bill of materials), which is why you often leave out the version on a dependency.
- To see what was picked: `mvn dependency:tree` or `./gradlew dependencies`.

### 3.5 The fat jar

When you package a Spring Boot app, it builds a **fat jar**: one `.jar` that contains your code plus every library inside `BOOT-INF/lib`. Running `java -jar bank.jar` builds the classpath from inside that file.

### 3.6 The `classpath:` prefix

In config, `classpath:` means "look inside the app's classpath", not on the disk:

```properties
spring.sql.init.schema-locations=classpath:db/schema.sql
```

This finds `src/main/resources/db/schema.sql`, because resources are copied onto the classpath.

## 4. Banking example

You add the PostgreSQL driver to the build:

```xml
<dependency>
    <groupId>org.postgresql</groupId>
    <artifactId>postgresql</artifactId>
    <scope>runtime</scope>
</dependency>
```

What happens:

1. Maven downloads `postgresql-42.7.x.jar` into `~/.m2/repository` (no version needed; the Spring Boot BOM picks it).
2. Maven adds that jar to the classpath when the app runs.
3. At startup, Spring Boot auto-configuration sees the driver class on the classpath, reads `spring.datasource.url` from `application.properties` (also on the classpath), and creates the `DataSource` for the accounts database.
4. Remove the dependency, and the driver is gone from the classpath. Startup fails with an error that no suitable driver was found.

## 5. Common beginner mistakes

- **Thinking the classpath is one folder.** It is a list of folders and jars.
- **Putting `application.properties` in the wrong folder.** If it isn't in `src/main/resources`, it isn't on the classpath, so Spring never reads it.
- **Adding a jar by hand** to a folder instead of declaring it in `pom.xml` / `build.gradle`. The build tool doesn't know about it, so it's missing from the classpath.
- **Using a file path instead of `classpath:`** for files inside the app. It works on your laptop and breaks inside the fat jar.
- **Ignoring version conflicts.** A `NoSuchMethodError` usually means the wrong version of a library won. Check `mvn dependency:tree`.

## 6. Interview corner

### Q1. What is the classpath?
- **What it is:** The list of folders and jar files the JVM searches to load classes and resources.
- **The goal:** Let the app find its own code and its libraries at runtime.
- **Banking example:** `AccountService.class` from `target/classes` and `postgresql.jar` from `~/.m2` are both on the classpath, so the app can load them.

### Q2. How does Spring Boot use the classpath?
- **What it is:** Auto-configuration checks which classes are on the classpath and sets things up to match.
- **The goal:** Less manual setup; adding a library is often enough to turn a feature on.
- **Banking example:** Adding the PostgreSQL driver makes Spring create the `DataSource`; adding `spring-boot-starter-web` makes it start Tomcat for the transfers API.

### Q3. What do `ClassNotFoundException` and `NoSuchMethodError` usually mean?
- **What it is:** `ClassNotFoundException` means a class is missing from the classpath. `NoSuchMethodError` usually means the wrong version of a library is on it.
- **The goal:** Know where to look first when the app fails to start or crashes at runtime.
- **Banking example:** If the transfer service throws `NoSuchMethodError` after a library upgrade, run `mvn dependency:tree` to see which version of the library won.

### Say it in about 30 seconds: "What is the classpath?"

"The classpath is the list of folders and jars the JVM searches to load classes and resources. Maven or Gradle builds it from our build file, so we rarely touch it by hand. It holds our compiled code, our resources like application.properties, and our library jars, with one version per library. In Spring Boot it also drives auto-configuration: for example, adding the PostgreSQL driver puts it on the classpath, and Spring sets up the DataSource for our accounts database automatically."

## 7. Quick recap

- The classpath is a **list of locations** (folders and jars), not a folder.
- It holds your compiled code, your resources, and your library jars.
- Libraries live in a shared cache (`~/.m2` or `~/.gradle`), not inside your project.
- Many versions can sit in the cache, but only **one version per library** goes on the classpath.
- Spring Boot reads the classpath for auto-configuration, component scanning, and `application.properties`.
- Easy way to remember: a Markdown file of links, where Java reads top to bottom and uses the first match.
