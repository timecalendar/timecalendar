# ImportFailure


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**reason** | [**ImportFailureReason**](ImportFailureReason.md) | Why the link gave no calendar. New reasons can appear: treat one you do not know as &#x60;unknown&#x60;. | [default to undefined]
**software** | **string** | The software of the school, when the link tells it. | [default to undefined]
**linkPage** | **string** | The page of the school where the student finds the right link, when the pasted link tells it. | [default to undefined]

## Example

```typescript
import { ImportFailure } from './api';

const instance: ImportFailure = {
    reason,
    software,
    linkPage,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
