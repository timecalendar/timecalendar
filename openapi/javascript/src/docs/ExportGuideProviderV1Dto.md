# ExportGuideProviderV1Dto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**slug** | **string** |  | [default to undefined]
**label** | **string** |  | [default to undefined]
**kind** | **string** |  | [default to undefined]
**selectable** | **boolean** |  | [default to undefined]
**compatibility** | [**ExportGuideCompatibilityV1Dto**](ExportGuideCompatibilityV1Dto.md) |  | [default to undefined]
**thumbnail** | [**ExportGuideImageV1Dto**](ExportGuideImageV1Dto.md) |  | [optional] [default to undefined]
**pages** | [**Array&lt;ExportGuidePageV1Dto&gt;**](ExportGuidePageV1Dto.md) |  | [default to undefined]

## Example

```typescript
import { ExportGuideProviderV1Dto } from './api';

const instance: ExportGuideProviderV1Dto = {
    slug,
    label,
    kind,
    selectable,
    compatibility,
    thumbnail,
    pages,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
