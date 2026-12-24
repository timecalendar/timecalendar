# CalendarMatchesRequest


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**account** | **string** | The account this device holds. When it is not the one of the token, the answer is &#x60;OTHER_ACCOUNT&#x60; and nothing is read. | [default to undefined]
**tokens** | **Array&lt;string&gt;** | The tokens of the calendars on this device. Not stored. | [default to undefined]

## Example

```typescript
import { CalendarMatchesRequest } from './api';

const instance: CalendarMatchesRequest = {
    account,
    tokens,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
