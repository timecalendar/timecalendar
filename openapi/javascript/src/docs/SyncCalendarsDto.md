# SyncCalendarsDto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**tokens** | **Array&lt;string&gt;** |  | [default to undefined]
**background** | **boolean** | The app refreshes without the student. The answer is what the server has saved: it asks no school and does not count the calendars as opened. | [optional] [default to undefined]
**staleWhileRevalidate** | **boolean** | Return saved classes right away when a calendar is due, and refresh it in the background instead of making the student wait on the school. A calendar whose classes were never saved still waits for the school. | [optional] [default to undefined]

## Example

```typescript
import { SyncCalendarsDto } from './api';

const instance: SyncCalendarsDto = {
    tokens,
    background,
    staleWhileRevalidate,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
