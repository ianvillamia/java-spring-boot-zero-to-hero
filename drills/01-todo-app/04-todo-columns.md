---
id: todo-04-todo-columns
title: Todo columns
track: 01-todo-app
order: 4
---

## Task

Add the columns to Todo: a required title of at most 100 characters, a required done flag, and an optional due date. Add the public constructor that sets the title and the due date.

## Hint

@Column with nullable and length for the title, a not-null column for the boolean, and java.time.LocalDate for the due date.

## Answer

```java
@Column(nullable = false, length = 100)
private String title;

@Column(nullable = false)
private boolean done;

private LocalDate dueDate;

public Todo(String title, LocalDate dueDate) {
    this.title = title;
    this.dueDate = dueDate;
}
```

## Blanks

- `@Column(nullable = false, length = 100)`
- `@Column(nullable = false)`
- `LocalDate`
- `this.title = title`
