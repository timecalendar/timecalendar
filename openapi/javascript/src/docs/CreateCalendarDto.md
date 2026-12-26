# CreateCalendarDto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**url** | **string** |  | [default to undefined]
**schoolId** | **string** |  | [optional] [default to undefined]
**schoolName** | **string** |  | [optional] [default to undefined]
**name** | **string** |  | [optional] [default to undefined]
**firstFailure** | **string** | The reason of the first failure of this import, when an earlier try failed. Only counted, to know which explanations help. Never refused: a later app can know more reasons than this server. | [optional] [default to undefined]
**customData** | **object** |  | [default to undefined]

## Example

```typescript
import { CreateCalendarDto } from './api';

const instance: CreateCalendarDto = {
    url,
    schoolId,
    schoolName,
    name,
    firstFailure,
    customData,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
