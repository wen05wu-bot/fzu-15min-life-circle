import {provideFluentDesignSystem,fluentButton,baseLayerLuminance,StandardLuminance} from '@fluentui/web-components';
// 注册项目使用的 Fluent 按钮组件。构建脚本把此入口打包成 dist/fluent.js。
provideFluentDesignSystem().register(fluentButton());
// 读取页面主题，同步 Fluent 组件所使用的基础亮度。
function theme(){baseLayerLuminance.setValueFor(document.body,document.documentElement.dataset.theme==='dark'?StandardLuminance.DarkMode:StandardLuminance.LightMode);}
window.addEventListener('campus-theme',theme);theme();
