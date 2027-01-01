// One manifest for offline staging and lazy, revision-pinned downloads.
export const models = [
  [
    'ormbg-ONNX',
    '034e2d884afbab897e10e78fc5bb566b29533fd6',
    {
      'config.json': 'fb59bc84a26fc6acace8fffd60dfd728eca5c05e',
      'preprocessor_config.json': '65bc0019f4c1113ba4edf8f8c0ac86a09628ce8a',
      'onnx/model_fp16.onnx': '06e4236d2c2fae771f56b6e4723b6ed870a554b661ea4da4a74f650bbd53cf57'
    }
  ],
  [
    'modnet-webnn',
    '6af52070d14deafc5e55ce6cc4d752a322cdff76',
    {
      'config.json': '154292c3340cdb954a8ab7fd2487c2eb08e3ceb2',
      'preprocessor_config.json': 'd7b6af45d24ee6442cf16bf806239100162c3fbd',
      'onnx/model_fp16.onnx': '25f165da9bfd30830a575f1f0490f1acd995975cb349bc02f3d79332e1fe5cf6'
    }
  ],
  [
    'depth-anything-v2-small',
    '4472b7362082ad9968fee890ca0f1e5aca36b93d',
    {
      'config.json': 'e6abe62678884ee132d00225851fd4b79c943edb',
      'preprocessor_config.json': 'a75aa1ee872be3855a1d40c3050dbea9063e411f',
      'onnx/model_q4f16.onnx': 'eca72971aea64216d767c70c534160de53b5435b588d362bac6dbd5a73f9bf1e',
      'onnx/model_quantized.onnx': 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d'
    }
  ]
]
export const revisions = Object.fromEntries(models.map(([key, rev]) => ['onnx-community/' + key, rev]))
