# 1.2 Spring arrives in 2003

> Builds on: [1.1 Life before Spring](01-life-before-spring.md) — Spring was built to fix the EJB 2 pains described there.

## 1. What it is

**Spring** is a framework for building Java applications. A **framework** is a ready-made set of code that gives your app a structure and handles common jobs, so you only write the parts that are special to your app.

Spring started from code in Rod Johnson's 2002 book *Expert One-on-One J2EE Design and Development*. It became an open-source project in 2003. **Open source** means the code is public and free to use. Spring Framework 1.0 was released in March 2004.

Spring was built on two simple ideas:

1. **Plain Java objects.** Your business classes are normal Java classes. They don't extend special framework classes or implement server interfaces. People call these **POJOs**, short for "Plain Old Java Objects".
2. **Dependency injection.** Your classes don't look up the objects they need. Instead, they say what they need (for example, in their constructor), and Spring hands those objects in. This is called **dependency injection**, often shortened to **DI**.

## 2. Why it matters

In [1.1](01-life-before-spring.md), a simple deposit needed four files, JNDI lookups, and an application server just to run a test.

Spring fixed this for our banking app:

- `AccountService` becomes **one plain class** with the deposit logic and nothing else.
- `AccountService` **receives** its `AccountRepository` instead of searching for it.
- Because it receives its repository, a test can hand it a **fake** repository. The test runs in milliseconds, with no server and no database.
- Spring can still add services like **transactions** around your plain class, without you writing server-specific code.

These ideas are still the core of Spring Boot today. Every `@Service` class you write later in this course is a direct descendant of this 2003 idea.

## 3. How it works

### Idea 1: plain Java objects

A POJO is just a class like this:

```java
public class AccountService {
    public void deposit(Long accountId, BigDecimal amount) {
        // business logic only
    }
}
```

No `SessionBean`. No `RemoteException`. No lifecycle methods you don't need. You can create it with `new`, call it from a `main` method, or call it from a test. The class doesn't even know Spring exists.

This matters because code that doesn't depend on a framework is:

- easier to read (only business logic),
- easier to test (no server needed),
- easier to move (it isn't tied to one product).

### Idea 2: dependency injection

`AccountService` needs an `AccountRepository` to load and save accounts. A **repository** is a class whose job is to read and write data, usually in a database.

There are two ways for `AccountService` to get its repository:

**Way A: the class gets it itself.** It calls `new JdbcAccountRepository()` or does a JNDI lookup. Now `AccountService` is glued to one specific repository. A test cannot swap it out.

**Way B: someone gives it to the class.** The class asks for it in its constructor:

```java
public class AccountService {

    private final AccountRepository accountRepository;

    public AccountService(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }
}
```

Way B is dependency injection. The class only says "I need *some* `AccountRepository`". Someone outside decides which one. In production that's a real database repository. In a test, it's a fake.

Notice that `AccountRepository` here is an **interface**, a Java type that lists methods without saying how they work. That lets any class that implements the interface be plugged in.

### Who does the giving? The Spring container

If classes don't create their own dependencies, something else must create all the objects and connect them. In Spring that something is the **container**. The container is the part of Spring that creates your objects, wires them together, and keeps them while the app runs. The objects it manages are called **beans**.

This flip, where the framework creates and connects your objects instead of your code doing it, is called **Inversion of Control** (IoC). You will study it in depth in [2.1](../02-spring-core/01-inversion-of-control-and-application-context.md).

### How you told Spring what to build in 2003: XML

In the early years, you described your beans in an XML file. Here is a simplified example for the bank:

```xml
<!-- applicationContext.xml (Spring 1.x style) -->
<beans>

    <bean id="accountRepository"
          class="com.example.bank.account.JdbcAccountRepository"/>

    <bean id="accountService"
          class="com.example.bank.account.AccountService">
        <constructor-arg ref="accountRepository"/>
    </bean>

</beans>
```

And you started the container like this:

```java
ApplicationContext context =
        new ClassPathXmlApplicationContext("applicationContext.xml");
AccountService accountService = context.getBean(AccountService.class);
```

Behind the scenes, step by step:

1. Spring reads the XML file.
2. It sees two bean definitions: `accountRepository` and `accountService`. A **bean definition** is a recipe that says which class to create and what to give it.
3. It notices `accountService` needs `accountRepository` (the `ref` attribute), so it creates the repository first.
4. It creates `AccountService` by calling its constructor and passing in the repository.
5. It stores both objects, ready to hand out.

Yes, this was still XML. But compare it to EJB 2: there were no special interfaces, no lookup code inside the classes, and no server required. The XML only described *wiring*. The classes stayed plain.

### Adding services without server code

EJB's biggest selling point was that the server added services such as transactions around your code. Spring offered the same thing for plain classes. It did this by wrapping your bean in a **proxy**, which is a stand-in object that sits in front of your object, does extra work (like starting a transaction), and then calls your real method. You'll learn this mechanism properly in [6.1](../06-mid-level/01-aop-and-proxies.md). For now, the key point: you could get "declarative transactions" without EJB and without an application server. **Declarative** means you state what you want ("this method runs in a transaction") instead of writing the code that does it.

### The XML goes away over time

XML wiring worked, but big apps had big XML files. Spring reduced it in steps:

- **Spring 2.5 (2007)** added annotation-based configuration. You could mark a class with `@Component` (or `@Service`, `@Repository`) and let Spring find it by scanning packages. `@Autowired` told Spring where to inject dependencies. An **annotation** is a label that starts with `@` and gives extra information about a class, method, or field.
- **Spring 3.0 (2009)** added Java-based configuration with `@Configuration` and `@Bean`. You could describe beans in normal Java code instead of XML, with the compiler checking your types.

The same wiring as above, in the annotation style that you'll use in this course:

```java
@Repository
public class JdbcAccountRepository implements AccountRepository { /* ... */ }

@Service
public class AccountService {

    private final AccountRepository accountRepository;

    public AccountService(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }
}
```

No XML. Spring scans the package, finds both classes, sees that the `AccountService` constructor needs an `AccountRepository`, and passes in the `JdbcAccountRepository`. (In modern Spring, when a class has only one constructor, you don't even need `@Autowired` on it.)

## 4. Banking example

Here is a simplified, early version of our deposit feature in the plain Spring style. Later lessons replace the hand-written repository with Spring Data JPA, but the shape stays the same.

```java
package com.example.bank.account;

public interface AccountRepository {
    Account findById(Long id);
    void save(Account account);
}
```

```java
package com.example.bank.account;

import java.math.BigDecimal;

public class AccountService {

    private final AccountRepository accountRepository;

    public AccountService(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    public void deposit(Long accountId, BigDecimal amount) {
        Account account = accountRepository.findById(accountId);
        account.deposit(amount);        // the Account adds the amount to its balance
        accountRepository.save(account);
    }
}
```

Compare this with the EJB 2 version from [1.1](01-life-before-spring.md): one class, the business logic, and a constructor. Nothing else.

### Testing it with a fake repository

Because `AccountService` receives its repository, a test can give it an in-memory fake. **In-memory** means the data lives in a normal Java collection, like a `Map`, instead of a database.

```java
package com.example.bank.account;

import java.util.HashMap;
import java.util.Map;

class InMemoryAccountRepository implements AccountRepository {

    private final Map<Long, Account> accounts = new HashMap<>();

    @Override
    public Account findById(Long id) {
        return accounts.get(id);
    }

    @Override
    public void save(Account account) {
        accounts.put(account.getId(), account);
    }
}
```

```java
@Test
void depositAddsMoneyToBalance() {
    InMemoryAccountRepository repository = new InMemoryAccountRepository();
    Account account = new Account(1L, "ACC-1001", new BigDecimal("100.00"));
    repository.save(account);

    AccountService accountService = new AccountService(repository);

    accountService.deposit(1L, new BigDecimal("50.00"));

    assertEquals(new BigDecimal("150.00"), repository.findById(1L).getBalance());
}
```

Notice what is missing:

- No application server.
- No database.
- No Spring at all. The test just uses `new`.

This test runs in milliseconds. You can have hundreds of them and run them every time you save a file. That was not realistic with EJB 2. (The `Account` constructor here is a simplified one for the example. You'll meet the full `Account` entity in [3.6](../03-fundamentals/06-dtos-vs-entities.md) and [5.2](../05-data/02-jpa-hibernate-entities-relationships.md). Testing tools like JUnit and Mockito are covered in [6.3](../06-mid-level/03-testing.md) and Part 9.)

### A transfer, wired the same way

A `TransferService` needs the repository too. With DI, it simply asks for it:

```java
public class TransferService {

    private final AccountRepository accountRepository;

    public TransferService(AccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    public void transfer(Long fromAccountId, Long toAccountId, BigDecimal amount) {
        Account from = accountRepository.findById(fromAccountId);
        Account to = accountRepository.findById(toAccountId);
        from.withdraw(amount);   // refuses if the balance is too low
        to.deposit(amount);
        accountRepository.save(from);
        accountRepository.save(to);
    }
}
```

Spring can create one repository and hand the **same** instance to both `AccountService` and `TransferService`. Neither service knows or cares where it came from. (The real `TransferService`, with a `TransferRequest` and a database transaction, arrives in [5.3](../05-data/03-transactions.md).)

## 5. Common beginner mistakes

- **Thinking dependency injection needs Spring.** DI is just a design idea: pass dependencies in, don't create them inside. The test above does DI by hand with `new`. Spring only automates it for a whole app.
- **Calling `new` on your own services inside other services.** If `TransferService` does `new AccountService(...)`, Spring didn't create that object. It won't get Spring's extras (like transactions), and you can't swap it in tests. Ask for it in the constructor instead.
- **Thinking Spring replaced all of Java EE.** Spring apps still use many Java EE (now Jakarta EE) standards, like servlets and JPA. Spring mainly replaced the heavy EJB programming model.
- **Thinking you still need XML.** XML configuration still works, but modern Spring Boot apps use annotations and Java configuration. You won't write Spring XML in this course.

## 6. Interview corner

### Q1. What is a POJO, and why did Spring care about it?

- **What it is:** A Plain Old Java Object, a normal class that doesn't extend or implement framework-specific types.
- **The goal:** Keep business code simple, portable, and testable without a server.
- **Banking example:** `AccountService` is just a class with a constructor and a `deposit` method. You can create it with `new` in a test and pass it a fake `AccountRepository`.

### Q2. What is dependency injection?

- **What it is:** A design where an object receives the objects it needs from outside, instead of creating or looking them up itself.
- **The goal:** Loose coupling: classes depend on interfaces, and the real implementation can be swapped (for example, a fake in tests).
- **Banking example:** `TransferService` takes an `AccountRepository` in its constructor. In production, Spring passes the database repository; in a unit test, you pass an in-memory one.

### Q3. How did Spring configuration change between Spring 1.x and Spring 3.0?

- **What it is:** Spring 1.x used XML files to describe beans; Spring 2.5 added annotations and package scanning; Spring 3.0 added Java configuration with `@Configuration` and `@Bean`.
- **The goal:** Less XML, more type-safe configuration that the compiler can check.
- **Banking example:** The XML `<bean id="accountService">` with a `<constructor-arg>` became a simple `@Service` annotation on `AccountService`, with the repository passed through the constructor.

## 7. Quick recap

- Spring became open source in 2003; Spring Framework 1.0 came out in March 2004.
- Its two core ideas: plain Java objects (POJOs) and dependency injection.
- The Spring container creates your beans and connects them, so classes don't look up their own dependencies.
- Because dependencies are passed in, business logic can be unit tested with fakes, without any server.
- XML wiring was later replaced by annotations (Spring 2.5) and Java configuration (Spring 3.0).

## 8. Next up

Spring made the code simple, but setting up a whole Spring app was still a lot of work. See how Spring Boot fixed that: [1.3 Spring Boot arrives in 2014](03-spring-boot-arrives-2014.md).
