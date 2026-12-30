---
id: todo-17-todo-service
title: TodoService with constructor injection
track: 01-todo-app
order: 17
---

## Task

Start TodoService: a Spring service that receives the TodoRepository and the TodoMapper through its constructor and keeps them in final fields.

## Hint

@Service, two private final fields, and one constructor that assigns them (no @Autowired needed).

## Answer

```java
package com.example.todo.todo;

import org.springframework.stereotype.Service;

@Service
public class TodoService {

    private final TodoRepository todoRepository;
    private final TodoMapper todoMapper;

    public TodoService(TodoRepository todoRepository, TodoMapper todoMapper) {
        this.todoRepository = todoRepository;
        this.todoMapper = todoMapper;
    }
}
```

## Blanks

- `@Service`
- `private final`
- `this.todoRepository = todoRepository`
- `this.todoMapper = todoMapper`
