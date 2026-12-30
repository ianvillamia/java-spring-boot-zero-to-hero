# 3.2 The main class and @SpringBootApplication

> Builds on: [3.1 Spring Initializr and common starters](01-spring-initializr-and-common-starters.md) and [2.5 How auto-configuration decides what to create](../02-spring-core/05-how-auto-configuration-works.md). Lesson 3.1 generated the project and its starters, and Part 2 covered the container, beans and auto-configuration. This lesson shows the one small class that starts all of it.

## 1. What it is

Every Spring Boot app has one **main class**. This is a normal Java class with a normal `public static void main` method, the method the Java Virtual Machine (JVM) calls first when a program starts.

In the banking app it looks like this:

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

Two things matter here:

- **`@SpringBootApplication`** is an annotation, a label you put on a class that tools and frameworks can read. This one tells Spring Boot "this is the starting point of the app, set everything up from here."
- **`SpringApplication.run(BankApplication.class, args)`** is the single line that actually starts Spring. It builds the container, creates the beans, starts the web server and gets the app ready to take requests.

That is the whole class. Spring Initializr generates it for you, and in most projects it never changes.

## 2. Why it matters

The banking app has many parts: `AccountController`, `AccountService`, `AccountRepository`, `TransferService`, a database connection, a web server, a JSON converter, and more. Something has to find all of those classes, create them in the right order, connect them to each other, and start a web server so requests can reach them.

Before Spring Boot, you wrote a lot of setup code and XML to do this (see Part 1). The main class replaces all of that with one annotation and one method call.

Knowing what this small class does matters for three practical reasons:

1. **Where you put the main class decides which classes Spring finds.** Put it in the wrong package and your `AccountController` is silently ignored, so every request returns 404.
2. **When the app fails to start**, the error message points at one of the startup steps ("no qualifying bean", "port 8080 already in use"). Knowing the steps tells you where to look.
3. **Interviewers ask about it** all the time, because it shows whether you understand Spring or just copy it.

## 3. How it works

### 3.1 The three annotations inside @SpringBootApplication

`@SpringBootApplication` is a shortcut. Putting it on a class is the same as putting these three annotations on it:

| Annotation | What it does |
|---|---|
| `@SpringBootConfiguration` | Marks the class as a configuration class, a class that can define beans. It is a special form of `@Configuration` (lesson 2.2). |
| `@EnableAutoConfiguration` | Turns on auto-configuration: Spring Boot looks at your classpath and creates the standard beans you probably need, such as the web server and the database connection (lesson 2.5). |
| `@ComponentScan` | Turns on component scanning: Spring searches packages for classes marked `@Component`, `@Service`, `@Repository`, `@RestController` and so on, and registers them as beans. |

The **classpath** is the list of all jar files and compiled classes your program can see while it runs. A **bean** is an object that Spring creates and manages for you.

So in plain words, the annotation says: "This class is configuration. Find my classes. Then add the standard setup for the libraries I have."

### 3.2 Why the main class lives in the base package

`@ComponentScan` with no settings starts scanning **from the package of the class it sits on**, and goes down into every sub-package. It never looks up or sideways.

`BankApplication` is in `com.example.bank`. So Spring scans:

```
com.example.bank
com.example.bank.account
com.example.bank.transfer
com.example.bank.config
... and every other package below com.example.bank
```

That is why the main class sits in the **base package**, the top package that all your other packages live under.

If you moved `BankApplication` into `com.example.bank.config`, Spring would only scan `com.example.bank.config` and below. It would never find `AccountController` in `com.example.bank.account`. The app would start fine, but `GET /api/accounts/1` would return 404, because no controller is registered for it.

### 3.3 What SpringApplication.run does

When you start the app (from your IDE, with `./mvnw spring-boot:run`, or with `java -jar bank-app.jar`), the JVM calls `main`, and `main` calls `SpringApplication.run(BankApplication.class, args)`. At a high level, `run` does five things, in order:

1. **Load the settings.** Spring gathers the app's settings, including the command-line `args` that `main` passed in, into one place. Lesson 2.6 covers where settings come from and which one wins.
2. **Create the ApplicationContext and scan for your beans.** The **ApplicationContext** is the Spring container, the object that holds and manages all beans (lesson 2.1). Component scanning walks the base package and finds your controllers, services, repositories and configuration classes.
3. **Apply auto-configuration.** Spring Boot adds the standard beans your starters need, such as the JSON converter and the database connection, but only where you haven't defined your own. Then Spring creates every bean in dependency order and passes each one what its constructor asks for.
4. **Start the embedded web server.** An **embedded web server** is a web server that runs inside your app instead of being installed separately. Spring Boot starts embedded Tomcat on port 8080.
5. **The app is ready for requests.** Spring logs a line like `Started BankApplication in 2.4 seconds`, and requests can now reach your controllers.

If any step fails, for example a bean cannot be created because something it needs is missing, `run` stops, prints the reason, and the program exits.

**Why the app keeps running after `main` returns.** Once the app is ready, `run` returns and `main` ends. The program does not stop, because Tomcat's own threads are still alive and waiting for requests. A **thread** is one independent path of work inside a program. When you stop the app (Ctrl+C, or the platform sends a stop signal), Spring closes the context, which shuts down the beans and stops Tomcat.

## 4. Banking example

Here is the main class together with the packages it scans:

```
src/main/java/com/example/bank/
├── BankApplication.java          <- main class, base package
├── account/                      <- scanned
│   ├── AccountController.java
│   ├── AccountService.java
│   └── AccountRepository.java
├── transfer/                     <- scanned
│   ├── TransferController.java
│   └── TransferService.java
└── config/                       <- scanned
    └── AppConfig.java
```

When you start the app, the five steps of `run` look like this:

1. Spring loads the app's settings.
2. The ApplicationContext is created, and scanning from `com.example.bank` finds `AccountController`, `AccountService`, `TransferController`, `TransferService` and `AppConfig`. Spring Data finds `AccountRepository` from the same starting package.
3. Auto-configuration sees the web and JPA starters and adds a JSON converter and a database connection. Spring then creates the beans: `AccountRepository` first, then `AccountService` with the repository passed into its constructor, then `AccountController` with the service.
4. Embedded Tomcat starts on port 8080.
5. The log says the app has started. A `GET /api/accounts/1` request now reaches `AccountController`.

Nothing in `BankApplication` changed to make any of this happen. Adding a new feature package, such as `com.example.bank.loan`, is enough for Spring to find it, because it sits below the main class.

## 5. Common beginner mistakes

- **Putting the main class in a sub-package.** If `BankApplication` sits in `com.example.bank.config`, controllers in `com.example.bank.account` are never found. The app starts, but requests return 404. Keep the main class in the base package.
- **Putting business code in the main class.** The main class should only start the app. Don't create services with `new`, don't open database connections, and don't pile `@Bean` methods in here. Put beans in feature packages or in `config/`.
- **Forgetting to pass `args` to `run`.** `SpringApplication.run(BankApplication.class)` without `args` still starts, but command-line settings such as `--spring.profiles.active=prod` are silently ignored.
- **Creating Spring beans with `new`.** `new AccountService(...)` inside your code gives you an object Spring knows nothing about. It does not get injected dependencies, transactions or other Spring features. Ask Spring for it through a constructor instead.

## 6. Interview corner

### Q1. What does @SpringBootApplication do?
- **What it is:** A shortcut annotation that combines `@SpringBootConfiguration`, `@EnableAutoConfiguration` and `@ComponentScan`.
- **The goal:** One annotation marks the starting point, turns on auto-configuration, and scans for your components, so you don't have to write that setup by hand.
- **Banking example:** On `BankApplication`, it makes Spring find `AccountController` and `TransferService` under `com.example.bank`, and auto-configures Tomcat, the JSON converter and the database connection from the starters in the build.

### Q2. What happens when you call SpringApplication.run?
- **What it is:** The method that starts the Spring container and the embedded web server.
- **The goal:** Turn your classes and settings into a running app: load settings, create the ApplicationContext and scan for beans, apply auto-configuration, start embedded Tomcat, and get ready for requests.
- **Banking example:** `run` finds `AccountController`, `AccountService` and `AccountRepository`, creates them in dependency order, starts Tomcat on 8080, and then `GET /api/accounts/1` works.

### Q3. Why must the main class be in the root package?
- **What it is:** Component scanning starts from the main class's package and goes down into sub-packages.
- **The goal:** Make sure every controller, service and repository is found without extra configuration.
- **Banking example:** With `BankApplication` in `com.example.bank`, both `com.example.bank.account.AccountController` and `com.example.bank.transfer.TransferService` are found. If it were in `com.example.bank.config`, neither would be.

## 7. Quick recap

- The main class `BankApplication` has `@SpringBootApplication` and one call to `SpringApplication.run(BankApplication.class, args)`.
- `@SpringBootApplication` = `@SpringBootConfiguration` + `@EnableAutoConfiguration` + `@ComponentScan`.
- Scanning starts at the main class's package and goes down, so the main class goes in the base package `com.example.bank`.
- `run` loads settings, creates the ApplicationContext and scans for beans, applies auto-configuration, starts embedded Tomcat, and gets the app ready for requests.
- The app keeps running after `main` returns because Tomcat's threads are still waiting for requests.

## 8. Next up

The app is now running, has found all its classes, and Tomcat is waiting for requests. [3.3 Controller layer](03-controller-layer.md) follows the next step: how an HTTP request travels from Tomcat to a method in `AccountController`, and what that method should do with it.
