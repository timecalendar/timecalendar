# SyncCalendarsDto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**tokens** | **Array&lt;string&gt;** |  | [default to undefined]
**background** | **boolean** | The app refreshes without the student. The answer is what the server has saved: it asks no school and does not count the calendars as opened. | [optional] [default to undefined]

## Example

```typescript
import { SyncCalendarsDto } from './api';

const instance: SyncCalendarsDto = {
    tokens,
    background,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
