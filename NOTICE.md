# 素材与第三方声明

## 内置图像

本项目使用 ImageGen 生成三幅示例画和三张预览纹理。

| 文件 | 用途 |
| --- | --- |
| assets/orca.png | 虎鲸跃海 |
| assets/bridge.png | 熔岩吊桥 |
| assets/cat.png | 探头橘猫 |
| assets/floor.png | 广场砖 |
| assets/asphalt.png | 沥青地 |
| assets/shade.png | 树影 |

这些素材随工具提供，用于演示、预览和试印。代码的 MIT 许可不涵盖图像。公开展示或商业使用时，请自行确认所用图像的权利。用户导入的图片归各自的权利人所有。

## 第三方组件

- [Tabler Icons](https://github.com/tabler/tabler-icons) 提供界面图标，采用 MIT 许可。
- [fflate](https://github.com/101arrowz/fflate) 提供压缩能力，采用 MIT 许可。
- [esbuild](https://github.com/evanw/esbuild) 和 [sharp](https://github.com/lovell/sharp) 用于构建，分别采用 MIT 和 Apache-2.0 许可。

构建时会把 Tabler Icons 和 fflate 随包提供的许可原文附在生成的 HTML 文件末尾。其余依赖和版本见 package-lock.json，各自的许可文件随依赖安装。
