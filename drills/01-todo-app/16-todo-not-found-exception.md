---
id: todo-16-todo-not-found-exception
title: TodoNotFoundException
track: 01-todo-app
order: 16
---

## Task

Write the unchecked exception the service throws when no todo has the requested id. Its message names the id.

## Hint

Extend RuntimeException and pass a message built from the id to the parent constructor.

## Answer

```java
package com.example.todo.todo;

public class TodoNotFoundException extends RuntimeException {

    public TodoNotFoundException(Long id) {
        super("Todo " + id + " not found");
    }
}
```

## Blanks

- `extends RuntimeException`
- `super`
