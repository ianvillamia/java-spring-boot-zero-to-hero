---
id: todo-12-weekday-annotation
title: Custom validation annotation
track: 01-todo-app
order: 12
---

## Task

Write a custom Bean Validation annotation @Weekday for LocalDate fields, in package com.example.todo.common. It fails on Saturdays and Sundays with the message "must be a weekday", and WeekdayValidator does the check.

## Hint

@Constraint pointing at the validator, @Target and @Retention, and the three members every constraint needs: message, groups and payload.

## Answer

```java
package com.example.todo.common;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Constraint(validatedBy = WeekdayValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
public @interface Weekday {

    String message() default "must be a weekday";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
```

## Blanks

- `@Constraint(validatedBy = WeekdayValidator.class)`
- `@Retention(RetentionPolicy.RUNTIME)`
- `@interface`
- `message()`
- `groups()`
- `payload()`
