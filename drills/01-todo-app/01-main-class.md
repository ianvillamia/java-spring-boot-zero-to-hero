---
id: todo-01-main-class
title: Main class
track: 01-todo-app
order: 1
---

## Task

Write the main class of the Todo app in package com.example.todo. It turns on auto-configuration and component scanning, and starts the app.

## Hint

One Boot annotation on the class, and SpringApplication's static run method in main.

## Answer

```java
package com.example.todo;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class TodoApplication {

    public static void main(String[] args) {
        SpringApplication.run(TodoApplication.class, args);
    }
}
```

## Blanks

- `@SpringBootApplication`
- `SpringApplication.run`
- `TodoApplication.class`
