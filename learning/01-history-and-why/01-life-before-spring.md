# 1.1 Life before Spring

## 1. What it is

Before Spring existed, the standard way to build large business applications in Java was **J2EE**, later renamed **Java EE**. J2EE (Java 2 Platform, Enterprise Edition) was a set of official specifications for big server-side applications. A **specification** is a written rulebook that says what a feature must do. Different companies then wrote their own products that followed it.

The heart of J2EE for business logic was **EJB**, short for **Enterprise JavaBeans**. An EJB is a Java class that lives inside a special server and gets extra services from it, such as transactions, security, and remote access. In this lesson we look at **EJB 2.x**, the version most teams used in the early 2000s. It is the version Spring was created to replace.

In short: before Spring, writing the business logic for something as simple as "deposit money into an account" meant writing several extra files and running everything inside a large, heavy server.

## 2. Why it matters

You will probably never write an EJB 2 bean. So why learn about it?

Because almost every design choice in Spring is an answer to a pain from this era. When you understand the pain, the Spring features stop looking like magic and start looking like obvious fixes:

- Spring lets you write **plain Java classes**, because EJB 2 forced you to write special classes tied to the server.
- Spring uses **dependency injection**, because in EJB 2 your code had to go and look up everything it needed by name.
- Spring apps are **easy to unit test**, because EJB 2 code was very hard to test without starting a server.
- Spring Boot uses almost **no XML**, because EJB 2 needed a lot of it.

Think about our banking app. It has customers, accounts, deposits, withdrawals, transfers, and a transaction history. The actual business rules are simple: "add money to the balance", "refuse a withdrawal if there isn't enough money". In the EJB 2 world, those few lines of real logic were buried under a pile of required ceremony.

## 3. How it works

### The application server

An **application server** is a big program that runs your enterprise application and gives it services. Well-known ones from that time include IBM WebSphere, BEA WebLogic, and JBoss.

You did not run your app with a simple `main` method. Instead:

1. You wrote your classes and XML files.
2. You packaged them into an archive file (an EAR or a JAR with a special layout). An **archive** here is a zip file with a fixed folder structure.
3. You copied, or "deployed", that archive into the running application server.
4. The server read your XML files, created your objects, and wrapped them with its services.
5. Only then could your code run.

The server was the boss. Your classes could not live on their own.

### What an EJB 2 session bean needed

A **session bean** was the kind of EJB used for business logic, such as an account service. To create one, you had to write at least **four pieces**:

1. **A remote interface.** This lists the business methods that callers can use. Every method had to declare `RemoteException`, because the call might travel over the network.
2. **A home interface.** This is a factory that callers use to get an instance of the bean. A **factory** is an object whose job is to create other objects.
3. **The bean class.** This holds the real logic. It had to implement the `SessionBean` interface and provide several lifecycle methods that the server would call.
4. **A deployment descriptor.** This is an XML file named `ejb-jar.xml` that tells the server about the bean: its name, its interfaces, and how transactions should work. Many servers also needed a second, vendor-specific XML file.

Here is a **simplified** sketch of what a deposit feature looked like. The goal is to show the shape, not every detail.

The remote interface:

```java
// Simplified EJB 2.x style. Do not write code like this today.
import javax.ejb.EJBObject;
import java.math.BigDecimal;
import java.rmi.RemoteException;

public interface AccountService extends EJBObject {
    void deposit(Long accountId, BigDecimal amount) throws RemoteException;
}
```

The home interface:

```java
import javax.ejb.CreateException;
import javax.ejb.EJBHome;
import java.rmi.RemoteException;

public interface AccountServiceHome extends EJBHome {
    AccountService create() throws CreateException, RemoteException;
}
```

The bean class:

```java
import javax.ejb.SessionBean;
import javax.ejb.SessionContext;
import java.math.BigDecimal;

public class AccountServiceBean implements SessionBean {

    private SessionContext context;

    // The real business logic: a few lines.
    public void deposit(Long accountId, BigDecimal amount) {
        // look up the account, add the amount, save it
    }

    // Methods the server requires, even if you don't need them.
    public void ejbCreate() { }
    public void ejbActivate() { }
    public void ejbPassivate() { }
    public void ejbRemove() { }
    public void setSessionContext(SessionContext context) {
        this.context = context;
    }
}
```

And a sketch of the deployment descriptor:

```xml
<!-- ejb-jar.xml (simplified) -->
<ejb-jar>
  <enterprise-beans>
    <session>
      <ejb-name>AccountService</ejb-name>
      <home>com.example.bank.AccountServiceHome</home>
      <remote>com.example.bank.AccountService</remote>
      <ejb-class>com.example.bank.AccountServiceBean</ejb-class>
      <session-type>Stateless</session-type>
      <transaction-type>Container</transaction-type>
    </session>
  </enterprise-beans>
  <assembly-descriptor>
    <container-transaction>
      <method>
        <ejb-name>AccountService</ejb-name>
        <method-name>*</method-name>
      </method>
      <trans-attribute>Required</trans-attribute>
    </container-transaction>
  </assembly-descriptor>
</ejb-jar>
```

Notice something odd: the bean class `AccountServiceBean` does not even implement `AccountService`. The server connects them at deployment time by reading the XML. If you made a typo in a method name, the compiler could not warn you. You found out only when you deployed.

### How a caller got hold of the bean: JNDI lookups

Now imagine a transfer feature that needs the account service. It could not just say `new AccountServiceBean()`, because the server must create and manage the bean. Instead, the caller had to **look it up**.

**JNDI** (Java Naming and Directory Interface) is a standard way to find objects by name, a bit like a phone book. The server registers each bean under a name, and your code asks the phone book for it.

A simplified version:

```java
// Simplified EJB 2.x client code
InitialContext ctx = new InitialContext();
Object ref = ctx.lookup("java:comp/env/ejb/AccountService");
AccountServiceHome home =
        (AccountServiceHome) PortableRemoteObject.narrow(ref, AccountServiceHome.class);
AccountService accountService = home.create();

accountService.deposit(1001L, new BigDecimal("50.00"));
```

Step by step, the caller had to:

1. Create a JNDI context (connect to the phone book).
2. Look up the home interface by a string name.
3. Convert ("narrow") the result to the right type.
4. Ask the home to create the service.
5. Finally call the business method, while handling `RemoteException`, `CreateException`, and `NamingException`.

Five steps and several checked exceptions, just to call `deposit`. And this lookup code was mixed right into the business code. Teams wrote helper classes (often called "service locators") to hide it, but the problem stayed: **each class was responsible for finding its own dependencies**. A **dependency** is another object your class needs to do its work, like the transfer feature needing the account service.

### Entity beans: data was also heavy

EJB 2 also had **entity beans**, which represented rows in a database. They had their own interfaces, their own XML, and their own rules. Many teams found them slow and hard to use, and avoided them. This frustration is one reason why simpler tools like Hibernate became popular. You will meet Hibernate's modern form in [5.2](../05-data/02-jpa-hibernate-entities-relationships.md).

### Why testing was so hard

A **unit test** is a small, fast test that checks one class on its own, without databases or servers. Unit tests are the safety net that lets you change code with confidence.

With EJB 2, unit testing business logic was painful:

1. **The bean depended on the server.** It used `SessionContext` and JNDI. Outside the server, these things did not exist.
2. **Dependencies were looked up, not given.** If your transfer code looked up the account service through JNDI, a test could not easily swap in a fake one.
3. **The real check needed deployment.** To see if the code truly worked, you packaged it, deployed it to the server, and called it. Server startup and deployment could take minutes.
4. **Slow feedback.** If one test cycle takes minutes, developers run tests less often. Bugs are found later, when they cost more to fix.

### The overall feeling

Put it all together and the daily experience was:

- Lots of files for a small feature.
- Lots of XML, with errors found only at deploy time.
- Business code tied to one kind of server.
- Slow build, deploy, test cycles.
- Most of the code was about the framework, not about the bank.

This is the world that Spring was born into.

## 4. Banking example

Let's compare what the bank **needs** with what EJB 2 **required**.

What the bank needs for a deposit is really just this logic:

```java
// The business rule we actually care about
public void deposit(Long accountId, BigDecimal amount) {
    Account account = accountRepository.findById(accountId);
    account.deposit(amount);         // balance = balance + amount
    accountRepository.save(account);
}
```

Three lines. A `BigDecimal` is a Java type for exact decimal numbers, which is what you should always use for money.

What EJB 2 required to ship those three lines:

| Piece | Purpose |
|---|---|
| `AccountService` (remote interface) | Lists `deposit` and declares `RemoteException` |
| `AccountServiceHome` (home interface) | Factory with `create()` |
| `AccountServiceBean` (bean class) | The three lines, plus five empty lifecycle methods |
| `ejb-jar.xml` | Connects the pieces, sets transactions |
| Vendor XML file | Server-specific settings |
| JNDI lookup code in every caller | Finds the bean at runtime |

Now think about a money transfer. A transfer is one withdrawal plus one deposit, and both must succeed or both must fail. The transfer code would need to look up the account service through JNDI, handle all its exceptions, and rely on XML to get the transaction rules right. To test "a transfer fails if the balance is too low", you would deploy everything to the server first.

Keep this picture in mind. In the next lesson, the same deposit becomes one plain Java class you can test in milliseconds.

## 5. Common beginner mistakes

- **Thinking "Java EE was bad, so everything in it was bad."** Many good ideas came from it: declarative transactions, standard APIs for servlets, persistence, and validation. Spring kept using many of these standards. The problem was mostly the heavy EJB 2 programming model.
- **Mixing up Java EE and EJB.** Java EE is the whole platform (servlets, database access, messaging, and more). EJB was one part of it. Spring replaced the EJB part for most teams, not all of Java EE.
- **Thinking modern EJB looks like this.** EJB 3.0 (Java EE 5, 2006) became much simpler and used annotations, partly because of Spring's success. This lesson is about EJB 2.x, the version that caused the pain.
- **Copying old code from the internet.** You may still find EJB 2 or JNDI lookup code in old tutorials and old systems. Don't use it as a model for new code.

## 6. Interview corner

### Q1. What problems did Spring try to solve when it first appeared?

- **What it is:** Spring was a reaction to the heavy EJB 2 programming model of J2EE.
- **The goal:** Let developers write plain Java classes, get dependencies handed to them instead of looking them up, use less XML, and test business logic without an application server.
- **Banking example:** In EJB 2, a deposit needed a home interface, a remote interface, a bean class, and XML. With Spring, the deposit is a normal `AccountService` class that receives an `AccountRepository` in its constructor.

### Q2. What is JNDI, and why was looking things up a problem?

- **What it is:** JNDI is a Java standard for finding objects by name, like a phone book that the server keeps.
- **The goal:** It let code find shared resources, such as EJBs and database connections, managed by the server.
- **Banking example:** A transfer feature had to look up `AccountServiceHome` by a string name, narrow it, and call `create()`. That code tied the transfer logic to the server and made it hard to swap in a fake account service for a test.

### Q3. Why was EJB 2 code hard to unit test?

- **What it is:** The beans depended on the server's context and on JNDI, which only exist inside a running application server.
- **The goal:** A unit test should check one class quickly, without a server or database.
- **Banking example:** Checking "a withdrawal larger than the balance is refused" meant packaging and deploying to the server first, instead of running a test that finishes in milliseconds.

## 7. Quick recap

- Before Spring, enterprise Java used J2EE/Java EE, and business logic usually lived in EJB 2.x beans.
- One EJB 2 session bean needed a remote interface, a home interface, a bean class, and XML deployment descriptors.
- Code found its dependencies through JNDI lookups, which tied it to the application server.
- Testing required deploying to a heavy server, so feedback was slow.
- Spring's main features, plain classes, dependency injection, and easy testing, are direct answers to these problems.

## 8. Next up

Next, see how Spring replaced all of this with plain Java objects and dependency injection: [1.2 Spring arrives in 2003](02-spring-arrives-2003.md).
