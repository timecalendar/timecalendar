# Repeat


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**from** | **string** | The day of the first date. | [default to undefined]
**shift** | **number** | How many days the student moved the series. 0 at first. | [default to undefined]
**every** | **number** | 1 for every week, 2 for every other week. | [default to undefined]
**unit** | **string** |  | [default to undefined]
**weekdays** | **Array&lt;number&gt;** | For weeks only, and with two days or more: sorted, 1 is Monday and 7 is Sunday. | [default to undefined]
**until** | **string** | The last day it may happen on. Null: it never ends. | [default to undefined]
**zone** | **string** | The place whose clock it follows. The server takes one that it does not know. | [default to undefined]

## Example

```typescript
import { Repeat } from './api';

const instance: Repeat = {
    from,
    shift,
    every,
    unit,
    weekdays,
    until,
    zone,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
