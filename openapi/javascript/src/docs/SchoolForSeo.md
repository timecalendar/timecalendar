# SchoolForSeo


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** |  | [default to undefined]
**code** | **string** |  | [default to undefined]
**name** | **string** |  | [default to undefined]
**seoUrl** | **string** | The URL of the school landing page for SEO purposes | [optional] [default to undefined]
**siteUrl** | **string** |  | [default to undefined]
**imageUrl** | **string** |  | [default to undefined]
**imageUrlDark** | **string** |  | [default to undefined]
**intranetUrl** | **string** |  | [default to undefined]
**visible** | **boolean** |  | [default to undefined]
**createdAt** | **string** |  | [default to undefined]
**updatedAt** | **string** |  | [default to undefined]
**deletedAt** | **string** |  | [optional] [default to undefined]
**assistant** | [**SchoolAssistant**](SchoolAssistant.md) |  | [default to undefined]
**fallbackAssistant** | [**SchoolAssistant**](SchoolAssistant.md) |  | [optional] [default to undefined]
**exportGuide** | [**SchoolExportGuideRefV1**](SchoolExportGuideRefV1.md) |  | [default to undefined]
**profile** | [**SchoolProfileGet**](SchoolProfileGet.md) |  | [optional] [default to undefined]

## Example

```typescript
import { SchoolForSeo } from './api';

const instance: SchoolForSeo = {
    id,
    code,
    name,
    seoUrl,
    siteUrl,
    imageUrl,
    imageUrlDark,
    intranetUrl,
    visible,
    createdAt,
    updatedAt,
    deletedAt,
    assistant,
    fallbackAssistant,
    exportGuide,
    profile,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
