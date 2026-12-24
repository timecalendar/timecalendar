# ClassCopy


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**uid** | **string** |  | [default to undefined]
**title** | **string** | Up to 2,000 characters. | [default to undefined]
**titleKey** | **string** |  | [default to undefined]
**start** | **string** | UTC. | [default to undefined]
**end** | **string** | UTC. | [default to undefined]
**location** | **string** |  | [default to undefined]
**calendarId** | **string** | A hint: the calendar may have been replaced since. | [default to undefined]
**hadTwin** | **boolean** | Another class had the same title and start. | [default to undefined]

## Example

```typescript
import { ClassCopy } from './api';

const instance: ClassCopy = {
    uid,
    title,
    titleKey,
    start,
    end,
    location,
    calendarId,
    hadTwin,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
