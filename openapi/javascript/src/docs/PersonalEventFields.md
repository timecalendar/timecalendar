# PersonalEventFields


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**title** | **string** |  | [optional] [default to undefined]
**color** | **string** |  | [optional] [default to undefined]
**time** | [**PersonalEventTime**](PersonalEventTime.md) |  | [optional] [default to undefined]
**location** | **string** |  | [optional] [default to undefined]
**description** | **string** |  | [optional] [default to undefined]
**exam** | **string** | Null: decided by the title, as without an account. | [optional] [default to undefined]
**repeat** | [**Repeat**](Repeat.md) |  | [optional] [default to undefined]
**partOf** | [**DateOfSeries**](DateOfSeries.md) |  | [optional] [default to undefined]

## Example

```typescript
import { PersonalEventFields } from './api';

const instance: PersonalEventFields = {
    title,
    color,
    time,
    location,
    description,
    exam,
    repeat,
    partOf,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
