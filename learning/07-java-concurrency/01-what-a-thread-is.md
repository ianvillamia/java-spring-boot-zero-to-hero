# 7.1 What a thread is

> Builds on: [6.6 Async work and scheduling](../06-mid-level/06-async-and-scheduling.md), [2.4 Bean scopes and lifecycle](../02-spring-core/04-bean-scopes-and-lifecycle.md), and [3.2 The main class and @SpringBootApplication](../03-fundamentals/02-main-class-and-springbootapplication.md). You've seen request threads in log lines and pool threads running `@Async` methods. Part 7 shows what is really going on, with small plain-Java programs you run yourself.

## 1. What it is

A **thread** is one line of work inside a running program. It runs your code one step at a time. A program can have many threads running at once, and every Java program starts with one, named `main`:

```java
System.out.println(Thread.currentThread().getName());   // prints: main
```

- A **process** is a running program, like the JVM running `bank-app.jar`. It has its own memory.
- A **thread** lives inside a process. All threads of one process share that process's memory.
- A **CPU core** runs one thread's instructions at a time. A laptop has 8 or more cores.

## 2. Why it matters

On payday, hundreds of customers check balances and send transfers at the same moment. With one thread, customer 500 would wait for the 499 before them. With many threads, the bank serves them all at once, and keeps working while some of them wait for the database.

The price: threads share memory, so two threads can change the same object at the same moment. That's where the hardest Java bugs come from, and every lesson in Part 7 builds on this one.

## 3. How it works

### 3.1 Run it: two threads at once

Every demo in Part 7 is one file you run directly with Java 21: no Maven, no Spring, no compile step. Save this as `TwoThreads.java`:

```java
public class TwoThreads {

    public static void main(String[] args) {
        Runnable work = () -> {
            for (int step = 1; step <= 3; step++) {
                System.out.println(Thread.currentThread().getName() + " step " + step);
                pause(10);
            }
        };

        Thread a = new Thread(work, "thread-A");
        Thread b = new Thread(work, "thread-B");
        a.start();
        b.start();

        System.out.println(Thread.currentThread().getName() + " is done");
    }

    static void pause(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
```

```bash
java TwoThreads.java
```

```
main is done
thread-A step 1
thread-B step 1
thread-B step 2
thread-A step 2
thread-A step 3
thread-B step 3
```

Run it three times. The A and B lines swap places from run to run, because the two threads really run side by side. Two more things to notice:

- `main` printed "is done" first, yet the program kept going. The JVM exits only when every **non-daemon** thread has finished. A **daemon** thread is a background helper that doesn't keep the JVM alive; normal threads are non-daemon.
- `new Thread(work, "thread-A")` named the thread, and `getName()` printed it. Names show up in log lines and thread dumps.

### 3.2 Who decides the order: the scheduler

The operating system's **scheduler** decides which thread runs on which core, and for how long:

1. A thread runs on a core for a short slice of time.
2. The scheduler pauses it and lets another thread run. This is a **context switch**.
3. Later, the paused thread continues exactly where it stopped.
4. A thread that is waiting (for the database, a lock, a timer) gets no turn until it's ready.

A thread can be paused between any two steps, even in the middle of one line of Java. So never rely on "thread A will surely go first".

- **Concurrency**: many tasks in progress at the same time, taking turns.
- **Parallelism**: tasks running at the exact same instant on different cores.

### 3.3 Shared heap, private stacks

This is the most important picture in Part 7:

```
            Process: bank-app (one JVM)
 ┌──────────────────────────────────────────────────┐
 │ Thread 1 stack     Thread 2 stack    Thread 3 ...│
 │ ┌─────────────┐    ┌─────────────┐               │
 │ │ transfer()  │    │ getAccount()│               │
 │ │  amount=50  │    │  id=7       │               │
 │ └─────────────┘    └─────────────┘               │
 │ Heap (shared by all threads)                     │
 │   TransferService bean   Account ACC-1001        │
 └──────────────────────────────────────────────────┘
```

- Each thread has its own **stack**: the chain of method calls it's in, with their **local variables** and parameters. No other thread can see it.
- All threads share the **heap**: every object made with `new`, including Spring beans. If two threads can reach the same object, both can change it.

In the demo, `step` is a local variable, so A and B each counted 1, 2, 3 without mixing. That's why lesson [2.4](../02-spring-core/04-bean-scopes-and-lifecycle.md) said "in a singleton, fields hold dependencies; method calls hold data".

### 3.4 Process vs thread, and thread states

| | Process | Thread |
|---|---|---|
| What it is | A running program | One line of work inside a process |
| Memory | Its own, separate from other processes | Shared with the other threads of its process |
| Cost to create | High | Lower, but not free (lesson [7.9](09-executorservice-and-thread-pools.md)) |

Three copies of the bank on three servers are three processes that share nothing in memory (lesson [8.4](../08-senior/04-monolith-modular-microservices.md)).

Every thread is in one **state** (`Thread.State`): `NEW`, `RUNNABLE`, `BLOCKED` (waiting for a lock, lesson [7.4](04-synchronized-and-locks.md)), `WAITING` or `TIMED_WAITING` (for example in `Thread.sleep`), or `TERMINATED`. A **thread dump**, such as `/actuator/threaddump` (lesson [6.4](../06-mid-level/04-logging-and-actuator.md)), lists every thread and its state.

## 4. Banking example

Two customers send requests at the same moment:

```
10:15:30.101 INFO [nio-8080-exec-1] c.e.bank.transfer.TransferService : Transfer completed: 1 -> 2 amount 50.00
10:15:30.102 INFO [nio-8080-exec-4] c.e.bank.account.AccountService   : Deposit completed: account 7 amount 20.00
```

1. Tomcat gives customer A's transfer thread `exec-1`, and customer B's deposit thread `exec-4`.
2. Both threads run at the same time, like thread-A and thread-B in the demo.
3. Both use the **same** `TransferService` and `AccountService` objects on the heap (singleton scope).
4. Each has its **own** stack, so `amount = 50.00` on `exec-1` and `amount = 20.00` on `exec-4` never mix.
5. When a request finishes, its thread goes back to Tomcat's pool to wait for the next one.

And `main`? `BankApplication.main` calls `SpringApplication.run`, which starts Tomcat and returns. The main thread ends, but the app keeps running, because Tomcat's non-daemon threads wait for requests. That's the demo's "main is done" on a bigger scale.

This is safe only because the services are stateless. Lesson [7.3](03-race-conditions-and-shared-data.md) shows what happens when two threads change the same object.

## 5. Common beginner mistakes

- **Thinking threads run in a fixed order.** The scheduler decides, and the order changes between runs.
- **Thinking one line of Java can't be interrupted.** A thread can be paused between any two machine steps.
- **Confusing process and thread.** Three app copies are three processes with separate memory; threads inside one copy share memory.
- **Assuming more threads always means faster.** With 8 cores, at most 8 threads compute at once. Extra threads help only while others wait.
- **Forgetting that objects are shared.** Locals are private; any object reachable from a shared bean is shared.
- **Expecting the program to end when `main` ends.** It ends when all non-daemon threads end.

## 6. Interview corner

### Q1. What is the difference between a process and a thread?
- **What it is:** A process is a running program with its own memory. A thread is a line of work inside a process; all its threads share that memory, but each has its own stack.
- **The goal:** Do many things at once inside one program cheaply, while keeping separate programs isolated.
- **Banking example:** Each copy of the bank is one process. Inside it, Tomcat's request threads share one `TransferService` bean, but each request's `amount` lives on its own stack.

### Q2. What do threads share, and what is private to each one?
- **What it is:** They share the heap, where all objects live. Each has a private stack with its method calls, local variables and parameters.
- **The goal:** Know which data needs protection: anything on the heap that more than one thread can reach and change.
- **Banking example:** A field in the singleton `TransferService` is shared by every request; a local `BigDecimal amount` inside `transfer()` is not.

### Q3. What is the difference between concurrency and parallelism?
- **What it is:** Concurrency is many tasks in progress at once, taking turns. Parallelism is tasks running at the same instant on different cores.
- **The goal:** Know that threads interleave unpredictably even on one core, so shared data needs care either way.
- **Banking example:** 200 request threads on 8 cores: all 200 are in progress, at most 8 run at once, and most just wait for PostgreSQL.

### Q4. Why doesn't a Spring Boot app stop when `main` returns?
- **What it is:** The JVM exits only when all non-daemon threads have finished, not when `main` returns.
- **The goal:** Understand what keeps a program alive.
- **Banking example:** `BankApplication.main` returns after `SpringApplication.run`, but Tomcat's non-daemon threads keep waiting for requests, so the bank stays up.

## 7. Quick recap

- A process is a running program with its own memory; a thread is a line of work inside it.
- Threads share the heap (objects); each has its own stack (locals and method calls).
- The scheduler can pause any thread at any moment, so the order between threads is unpredictable.
- Programs use many threads to serve many users, keep working while waiting, and use every core.
- The JVM stays alive while any non-daemon thread runs, which is why `main` can finish first.

## 8. Next up

The demo made threads with `new Thread(...)` and `start()`. [7.2 Creating and running threads](02-creating-and-running-threads.md) shows how to start a thread the right way, wait for it and stop it, and the classic `start()` vs `run()` bug.
