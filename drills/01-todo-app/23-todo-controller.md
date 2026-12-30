---
id: todo-23-todo-controller
title: TodoController
track: 01-todo-app
order: 23
---

## Task

Start TodoController: a REST controller for everything under /todos that receives TodoService through its constructor.

## Hint

@RestController, @RequestMapping with the base path, and constructor injection of the service.

## Answer

```java
package com.example.todo.todo;

import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/todos")
public class TodoController {

    private final TodoService todoService;

    public TodoController(TodoService todoService) {
        this.todoService = todoService;
    }
}
```

## Blanks

- `@RestController`
- `@RequestMapping("/todos")`
- `private final TodoService todoService`
