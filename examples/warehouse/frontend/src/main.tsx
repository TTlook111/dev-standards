import { createRoot } from 'react-dom/client';
import { App, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import WarehousePage from './modules/warehouse/WarehousePage';
import './styles.css';

// 全局设置中文控件、主色和表格密度。
createRoot(document.getElementById('root')!).render(
  <ConfigProvider
    locale={zhCN}
    theme={{
      token: {
        colorPrimary: '#2f63d5',
        colorText: '#1f2937',
        borderRadius: 6,
        fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
      },
      components: { Table: { cellPaddingBlock: 9, headerBg: '#f7f9fc', headerColor: '#5b6575' } },
    }}
  >
    <App>
      <WarehousePage />
    </App>
  </ConfigProvider>,
);
