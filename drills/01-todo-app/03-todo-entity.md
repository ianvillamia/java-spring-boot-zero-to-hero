---
id: todo-03-todo-entity
title: Todo entity with an id
track: 01-todo-app
order: 3
---

## Task

Start the Todo JPA entity in package com.example.todo.todo, mapped to the todos table. Give it a Long id that the database generates, a protected no-argument constructor for JPA, and a getter for the id.

## Hint

The jakarta.persistence annotations for an entity, its table, its id, and a generated value with the IDENTITY strategy.

## Answer

```java
package com.example.todo.todo;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "todos")
public class Todo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    protected Todo() {
    }

    public Long getId() {
        return id;
    }
}
```

## Blanks

- `@Entity`
- `@Table(name = "todos")`
- `@Id`
- `@GeneratedValue(strategy = GenerationType.IDENTITY)`
- `protected Todo()`
