from pathlib import Path
import re
out=Path('dist')
p=out/'index.html';s=p.read_text(encoding='utf-8')
s=re.sub(r'<p class="data-caveat">.*?</p>','<p class="data-caveat">按校园导览图补齐1—67号楼，均可选作出发点。楼栋为近似参考位置；67栋楼 + 5个校门等权评价。</p>',s)
s=re.sub(r'<p>研究区域采用.*?</p>','<p>研究区域采用用户提供的 OSM 福州大学旗山校区多面边界，面积约2.203平方公里。校门图层有5个点但没有正式门名，按源记录顺序编号。以用户最新校园导览图为楼号和排列依据，地图收录1—67号楼。保留此前详细地图中41栋楼的参考坐标；新增23栋，修正19、64、65号楼位置。新增及修正坐标以各区已有参考楼栋为锚点，对导览图作分区近似配准，不是实测位置或入口。共72个出发点，未提供人数表，统计按点等权计算，不代表学生人口覆盖。</p>',s)
s=s.replace('同一组49个出发点','同一组72个出发点').replace('67栋已收录 / 44栋参考定位 / 23栋待定位','1—67号楼已上图 · 全部为参考位置').replace('虚线为待定位楼栋，绿色边框为所选楼栋的图示邻近楼。','绿色边框为所选楼栋的图示邻近楼。')
s=s.replace('65号楼仅按截图标注纳入，不据此确认入住状态。','新导览图优先：19号楼位于二区20号楼东侧；64号楼位于四区43号楼东北侧；65—67号楼位于一区与五区之间。示意图不按比例，近似配准不能反映真实距离与入口，路线仅作教学估算。')
p.write_text(s,encoding='utf-8')
p=out/'app.js';s=p.read_text(encoding='utf-8').replace('44栋','67栋').replace('待定位楼栋可查看邻接关系','所有楼栋均可选作出发点');p.write_text(s,encoding='utf-8')
p=out/'building-relations.js';s=p.read_text(encoding='utf-8').replace('已有前两张详细地图的参考定位，可设为分析出发点；仍非实测入口。','已按最新导览图纳入主地图，可设为分析出发点；属于近似参考位置，非实测入口。');p.write_text(s,encoding='utf-8')
p=Path('verify-fzu.cjs');s=p.read_text(encoding='utf-8').replace('length,49','length,72').replace('population,49','population,72').replace('covered<=49','covered<=72');p.write_text(s,encoding='utf-8')
Path('导览图楼栋补全说明.md').write_text('''# 导览图楼栋补全

以用户提供的最新校园导览图为楼号及相对排列依据，补齐1—67号楼。
新增23栋：5、9、11、12、13、15、17、20、21、27、28、29、33、38、41、42、44、47、52、58、59、66、67。
修正19、64、65号楼位置；23、24号楼归入二区，64号楼归入四区。

保留原详细地图41栋参考坐标。其余26栋通过导览图像素坐标、各生活区已知楼栋参考坐标做最小二乘仿射近似定位；65—67号楼使用一区和五区的共同锚点。图示非等比例，所算经纬度仅为教学用近似位置，不能作为测绘或导航坐标。全部楼栋仍通过最近道路直线连接，未验证围墙及真实入口。

地图、出发点搜索及楼栋关系目录同步为67栋，另保留5个校门，共72个等权出发点。无宿舍人数数据，不计算人口覆盖。

生成程序：complete_guide_positions.py（从44栋版本一次性迁移），complete_building_catalog.py，update_guide_ui.py。原始数据文件不修改。
''',encoding='utf-8')
