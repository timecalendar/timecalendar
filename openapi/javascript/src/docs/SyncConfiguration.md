# SyncConfiguration


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**enabled** | **boolean** | False during a pause: edits wait on the device. | [default to undefined]
**minimumVersion** | **string** | The lowest version of the phone app that may sync. Null: no limit. | [default to undefined]

## Example

```typescript
import { SyncConfiguration } from './api';

const instance: SyncConfiguration = {
    enabled,
    minimumVersion,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
