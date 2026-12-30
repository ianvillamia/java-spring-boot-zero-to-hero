---
id: todo-13-weekday-validator
title: Its ConstraintValidator
track: 01-todo-app
order: 13
---

## Task

Write WeekdayValidator, the class that checks @Weekday. A missing date is valid (that is @NotNull's job); a Saturday or a Sunday is not.

## Hint

Implement ConstraintValidator with the annotation type and LocalDate, and override isValid using the date's day of the week.

## Answer

```java
package com.example.todo.common;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.time.DayOfWeek;
import java.time.LocalDate;

public class WeekdayValidator implements ConstraintValidator<Weekday, LocalDate> {

    @Override
    public boolean isValid(LocalDate value, ConstraintValidatorContext context) {
        if (value == null) {
            return true;
        }
        DayOfWeek day = value.getDayOfWeek();
        return day != DayOfWeek.SATURDAY && day != DayOfWeek.SUNDAY;
    }
}
```

## Blanks

- `ConstraintValidator<Weekday, LocalDate>`
- `isValid`
- `ConstraintValidatorContext context`
- `getDayOfWeek`
