# 2.3 Dependency injection

> Builds on: [2.2 Beans: @Component, @Bean, @Configuration](02-beans-component-bean-configuration.md) — now that Spring knows which beans exist, this lesson shows how it hands them to each other.

## 1. What it is

A **dependency** is an object that another object needs to do its job. `TransferService` needs an `AccountRepository` to load accounts, so `AccountRepository` is a dependency of `TransferService`.

**Dependency injection (DI)** means the dependency is *given to* the object from outside, instead of the object creating it itself. In Spring, the `ApplicationContext` does the giving.

There are three ways Spring can inject a dependency:

1. **Constructor injection:** through the class's constructor.
2. **Setter injection:** through a setter method, after the object is created.
3. **Field injection:** straight into a field, using `@Autowired` on the field.

All three work. **Constructor injection is the recommended one**, and this lesson explains exactly why.

## 2. Why it matters

In the banking app, `TransferService` moves money. To do that it needs three helpers:

- `AccountRepository` (load and save accounts),
- `TransactionRepository` (save history rows),
- `FeeCalculator` (work out a fee for the transfer).

How these helpers arrive affects:

- **Safety:** can `TransferService` ever exist with a missing helper and crash in the middle of a transfer?
- **Testing:** can you test `TransferService` with fake helpers without starting all of Spring?
- **Clarity:** can a reader see at a glance what `TransferService` depends on?

The injection style you choose answers these questions. Constructor injection answers all three well.

## 3. How it works

### 3.1 Constructor injection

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
}
```

What Spring does, step by step:

1. Spring has a bean definition for `TransferService` and looks at its constructors.
2. There is only one constructor, so Spring uses it. **You don't need `@Autowired`** when a class has a single constructor.
3. Spring reads the parameter types: `AccountRepository`, `TransactionRepository`, `FeeCalculator`.
4. For each type, it looks in the container for a matching bean. If one isn't created yet, Spring creates it first.
5. Spring calls `new TransferService(accountRepo, transactionRepo, feeCalculator)`.
6. The object is complete from the very first moment it exists.

If a class has **more than one** constructor, Spring doesn't know which to use. Then you mark the one Spring should call with `@Autowired`. With one constructor, leave `@Autowired` off; it's just noise.

### 3.2 Setter injection

```java
@Service
public class TransferService {

    private FeeCalculator feeCalculator;

    @Autowired
    public void setFeeCalculator(FeeCalculator feeCalculator) {
        this.feeCalculator = feeCalculator;
    }
}
```

Steps: Spring first calls the no-argument constructor, so the object exists with `feeCalculator == null`. Then Spring calls the setter. Between those two steps, the object is incomplete. The field also can't be `final`, so any code could replace it later.

Setter injection is fine for **optional** dependencies that have a sensible default. For required ones, it's the wrong tool.

### 3.3 Field injection

```java
@Service
public class TransferService {

    @Autowired
    private AccountRepository accountRepository; // not recommended
}
```

Steps: Spring calls the no-argument constructor, then uses **reflection** (Java's ability to read and change private fields while the program runs, skipping normal access rules) to set the private field directly.

It looks short and tidy, which is why you see it in old code and tutorials. But it has real costs, listed next.

### 3.4 Why constructor injection is preferred

1. **Fields can be `final`.** A `final` field must be set once, in the constructor, and can never change. Nobody can swap the repository halfway through a transfer.
2. **Required dependencies are guaranteed.** You can't create a `TransferService` without passing all three helpers. The compiler enforces it. There's no "half-built" state.
3. **Easy unit tests, no Spring needed.** In a test, you just call the constructor with fakes:
   ```java
   var service = new TransferService(fakeAccountRepo, fakeTransactionRepo, amount -> BigDecimal.ZERO);
   ```
   With field injection, the fields are private and only Spring can fill them, so tests need Spring or reflection tricks.
4. **Dependencies are visible.** The constructor is a clear list of what the class needs. If that list grows to eight or ten items, it's a signal that the class does too much and should be split.
5. **No reflection on private fields.** The object is built with a normal Java constructor call.
6. **Circular dependencies are caught early.** A **circular dependency** is when A needs B and B needs A. With constructor injection, Spring can't create either one first, so the app fails at startup with a clear error. That's good: circular dependencies are usually a design mistake. With field or setter injection, such loops can hide.

### 3.5 Injecting by type, and what happens when there are several candidates

Spring matches dependencies **by type**. If you ask for a `FeeCalculator` and there is exactly one `FeeCalculator` bean, Spring uses it.

But the bank has two fee rules:

```java
public interface FeeCalculator {
    BigDecimal calculateFee(BigDecimal amount);
}
```

```java
@Component
public class StandardFeeCalculator implements FeeCalculator {
    @Override
    public BigDecimal calculateFee(BigDecimal amount) {
        return amount.multiply(new BigDecimal("0.01")); // 1% in this example
    }
}
```

```java
@Component
public class PremiumFeeCalculator implements FeeCalculator {
    @Override
    public BigDecimal calculateFee(BigDecimal amount) {
        return BigDecimal.ZERO; // premium customers pay no fee in this example
    }
}
```

Now `TransferService` asks for "a `FeeCalculator`" and there are **two**. Spring refuses to guess. The app fails at startup with an error saying it expected a single matching bean but found two (`standardFeeCalculator` and `premiumFeeCalculator`).

There are three clean ways to fix this.

**Option A: `@Primary`, a default choice.**

```java
@Component
@Primary
public class StandardFeeCalculator implements FeeCalculator { ... }
```

When there are several candidates, Spring picks the one marked `@Primary`. Good when one implementation is the normal choice.

**Option B: `@Qualifier`, name the exact one.**

```java
public TransferService(AccountRepository accountRepository,
                       TransactionRepository transactionRepository,
                       @Qualifier("premiumFeeCalculator") FeeCalculator feeCalculator) {
    ...
}
```

`@Qualifier` tells Spring which bean (by name) to inject at this exact spot. It wins over `@Primary`. The default bean name is the class name with a lowercase first letter.

**Option C: inject all of them.**

```java
public TransferService(AccountRepository accountRepository,
                       TransactionRepository transactionRepository,
                       List<FeeCalculator> feeCalculators) {
    ...
}
```

When you ask for a `List<FeeCalculator>`, Spring injects **every** bean of that type. You can also ask for a `Map<String, FeeCalculator>`, where the keys are bean names. This is useful when the right choice depends on runtime data, such as the customer's plan. Lesson 8.1 builds on this to show the Strategy pattern.

### 3.6 What if a dependency doesn't exist at all?

If no bean of the needed type exists, the app fails at startup with an error like "required a bean of type '...FeeCalculator' that could not be found". The usual causes:

- the class is missing `@Component` (or a stereotype annotation),
- the class is outside the scanned packages (not under `com.example.bank`),
- the bean is only active in a different profile (lesson 2.6).

## 4. Banking example

Here is the full `TransferService` wiring, using `@Primary` for the default fee and constructor injection everywhere.

```java
package com.example.bank.transfer;

import java.math.BigDecimal;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

@Component
@Primary
public class StandardFeeCalculator implements FeeCalculator {

    @Override
    public BigDecimal calculateFee(BigDecimal amount) {
        return amount.multiply(new BigDecimal("0.01"));
    }
}
```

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

    // TransferResponse transfer(TransferRequest request) is built up in later lessons
}
```

What happens at startup:

1. Spring finds `TransferService`, `StandardFeeCalculator`, and `PremiumFeeCalculator` through component scanning.
2. To create `TransferService`, it needs a `FeeCalculator`. It finds two. One is `@Primary`, so it picks `StandardFeeCalculator`.
3. It also gets the `AccountRepository` and `TransactionRepository` beans.
4. It calls the constructor once. `TransferService` is complete and its fields can never change.

And a unit test needs no Spring at all:

```java
var transferService = new TransferService(
        fakeAccountRepository,
        fakeTransactionRepository,
        amount -> BigDecimal.ZERO   // a tiny FeeCalculator written as a lambda
);
```

Because `FeeCalculator` has one method, a lambda works as a quick fake. (Lesson 9.8 shows proper mocks with Mockito.)

## 5. Common beginner mistakes

1. **Using field injection because it's shorter.** It makes testing harder and hides dependencies. Use constructor injection with `final` fields.
2. **Adding `@Autowired` to a single constructor.** It's not wrong, just unnecessary. Spring uses a single constructor automatically.
3. **Two beans of one type with no tie-breaker.** The app won't start. Add `@Primary`, use `@Qualifier`, or inject a `List`.
4. **Calling `new` on a dependency inside the class.** Writing `new StandardFeeCalculator()` inside `TransferService` defeats DI. That object isn't a bean and can't be swapped.
5. **Huge constructors.** Ten dependencies means the class does too much. Split it, for example move statement logic into `StatementService`.
6. **"Fixing" a circular dependency by switching to field injection.** That hides the problem. Instead, rethink which class owns which job.

## 6. Interview corner

### Q1. What is dependency injection?
- **What it is:** A technique where an object receives the objects it needs from outside, instead of creating them itself.
- **The goal:** Loose coupling: classes depend on what they need, not on how it's built. That makes code easier to change and test.
- **Banking example:** `TransferService` receives `AccountRepository`, `TransactionRepository`, and `FeeCalculator` through its constructor. Spring decides which concrete objects to pass.

### Q2. Why is constructor injection preferred over field injection?
- **What it is:** Constructor injection passes dependencies as constructor parameters. Field injection sets private fields with reflection after the object is created.
- **The goal:** Objects that are always complete, immutable (`final` fields), easy to test without Spring, and honest about what they need.
- **Banking example:** A test creates `new TransferService(fakeAccounts, fakeTransactions, amount -> BigDecimal.ZERO)` in one line. With field injection, the test would need Spring or reflection to fill the private fields.

### Q3. How do you choose between several beans of the same type?
- **What it is:** Spring injects by type. When several beans match, you break the tie with `@Primary` (a default), `@Qualifier` (pick one by name), or by injecting a `List`/`Map` of all of them.
- **The goal:** Remove ambiguity so Spring can wire the app, while still allowing several implementations.
- **Banking example:** `StandardFeeCalculator` is `@Primary`, so `TransferService` gets it by default. A special report service can ask for `@Qualifier("premiumFeeCalculator")`. A service that picks a fee rule per customer can inject `List<FeeCalculator>`.

### Q4. What happens with a circular dependency?
- **What it is:** Bean A needs bean B and bean B needs bean A. With constructor injection, Spring can't create either first, so startup fails with an error.
- **The goal:** Find design problems early. A loop usually means two classes are too tangled.
- **Banking example:** If `AccountService` needs `TransferService` and `TransferService` needs `AccountService`, startup fails. A fix is to have both use `AccountRepository` directly, so neither needs the other.

## 7. Quick recap

- Dependency injection means objects receive their dependencies from outside.
- Spring supports constructor, setter, and field injection; prefer constructor injection with `final` fields.
- With a single constructor, no `@Autowired` is needed.
- Spring injects by type; break ties with `@Primary`, `@Qualifier`, or `List<...>`.
- Missing or circular dependencies fail at startup, which is a safety feature.

## 8. Next up

Each bean so far exists once and is shared by everyone. Is that always true, and when exactly is a bean born and destroyed? Next: [2.4 Bean scopes and lifecycle](04-bean-scopes-and-lifecycle.md).
