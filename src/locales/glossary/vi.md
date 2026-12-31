# Vietnamese glossary

Terms every `vi.json` string uses the same way. Rules for all catalogs are in
[docs/architecture/translation.md](../../../docs/architecture/translation.md).

## Style

- No pronoun for the user: “Nhấp để chỉnh sửa khu định cư”, “Bạn có chắc muốn xóa …?”. Use **bạn** only in questions.
- Buttons and menu items are the verb or a noun: “Lưu bản đồ”, “Xóa tất cả”.
- Tooltips are a short imperative (“Nhấp để …”) or a noun phrase.
- Quotes are “ ”. Keys keep Latin names: Ctrl, Shift, Alt, Enter, Esc.
- Brand and product names stay: Azgaar, Armoria, Dropbox, Discord.
- The product names are translated: “Trình tạo bản đồ giả tưởng”, in full “Trình tạo bản đồ giả tưởng của Azgaar”; the assistant is “Trợ lý Azgaar”.
- Keep labels short for narrow menu tabs.

## Map

| English                         | Vietnamese                       | Note                                          |
| ------------------------------- | -------------------------------- | --------------------------------------------- |
| map                             | bản đồ                           |                                               |
| burg                            | khu định cư                      | any settlement                                |
| capital                         | thủ đô                           |                                               |
| port                            | cảng                             |                                               |
| state                           | quốc gia                         | “nước” for short labels                       |
| province                        | tỉnh                             |                                               |
| culture                         | văn hóa                          |                                               |
| development / era               | trình độ phát triển / thời đại   | a people's technology level, 0–100            |
| religion                        | tôn giáo                         |                                               |
| namesbase                       | bộ tên                           |                                               |
| heightmap                       | bản đồ độ cao                    |                                               |
| template (heightmap)            | mẫu                              |                                               |
| cell                            | ô                                |                                               |
| grid                            | lưới                             |                                               |
| seed                            | seed                             |                                               |
| biome                           | quần xã sinh vật                 | “biome” where space is short                  |
| feature (island, lake…)         | địa hình                         |                                               |
| continent / island / isle       | lục địa / đảo / đảo nhỏ          |                                               |
| lake / sea / ocean / gulf       | hồ / biển / đại dương / vịnh     |                                               |
| coastline / coast / shore       | đường bờ biển / bờ biển / bờ     |                                               |
| river / source / mouth          | sông / nguồn / cửa sông          |                                               |
| route / road / trail / sea lane | tuyến / đường / lối mòn / hải lộ |                                               |
| elevation, height / depth       | độ cao / độ sâu                  |                                               |
| precipitation                   | lượng mưa                        |                                               |
| temperature                     | nhiệt độ                         |                                               |
| population / rural / urban      | dân số / nông thôn / đô thị      |                                               |
| relief                          | địa hình nổi                     |                                               |
| relief pool / relief rule       | nhóm địa hình nổi / quy tắc địa hình nổi |                                       |
| marker                          | điểm đánh dấu                    |                                               |
| label / added label             | nhãn / nhãn thêm                 |                                               |
| label group                     | nhóm nhãn                        |                                               |
| zone                            | vùng                             |                                               |
| emblem / coat of arms           | huy hiệu                         |                                               |
| charge / tincture / field       | hình tượng / màu huy hiệu / nền  |                                               |
| division / ordinary             | phân chia / hình chính           |                                               |
| note / legend                   | ghi chú / chú giải               |                                               |
| submap                          | bản đồ con                       |                                               |
| neutrals / wildlands            | not translated                   | map content                                   |
| frame / band / trim (map border) | Khung / Dải / Viền | |
| points / rhumb lines / fleur-de-lis (compass rose) | Cánh / Đường tà hành / Hoa bách hợp | |

## Politics, military, economy

| English                         | Vietnamese                       |
| ------------------------------- | -------------------------------- |
| diplomacy                       | ngoại giao                       |
| ally / enemy / vassal / suzerain | đồng minh / kẻ thù / chư hầu / tông chủ quốc |
| state form                      | thể chế                          |
| military / regiment             | quân sự / trung đoàn             |
| army / fleet / navy             | lục quân / hạm đội / hải quân    |
| unit (military)                 | đơn vị                           |
| battle / attacker / defender    | trận chiến / bên tấn công / bên phòng thủ |
| journey / segment / stay        | hành trình / chặng / lưu trú     |
| transport type                  | phương tiện                      |
| market                          | chợ                              |
| good / goods                    | hàng hóa                         |
| raw / manufactured good         | nguyên liệu / thành phẩm         |
| recipe                          | công thức                        |
| production                      | sản xuất                         |
| stock                           | tồn kho                          |
| demand / supply                 | cầu / cung                       |
| deal / trade                    | giao dịch / thương mại           |
| treasury                        | ngân khố                         |
| sales tax / poll tax            | thuế bán hàng / thuế đầu người   |
| prosperity / living standards   | thịnh vượng / mức sống           |
| desolate / destitute / poor / modest / comfortable / thriving / affluent / opulent / splendid / peerless | khốn cùng / bần cùng / nghèo / khiêm tốn / đầy đủ / thịnh đạt / sung túc / xa hoa / huy hoàng / vô song |
| consumption / need / want       | tiêu dùng / nhu cầu / mong muốn  |
| product (economy) / townspeople / rural people | sản phẩm / thị dân / dân quê     |
| exports / imports / trade balance | xuất khẩu / nhập khẩu / cán cân thương mại |
| inequality / tax burden         | bất bình đẳng / gánh nặng thuế   |
| sector: rural / manufacturing / trade | thôn quê / nghề thủ công / thương mại |
| economy type: agrarian / artisan / mercantile | nông nghiệp / thủ công / thương nghiệp |

## Interface

| English                         | Vietnamese                       |
| ------------------------------- | -------------------------------- |
| layer                           | lớp                              |
| style / style element           | kiểu / phần tử kiểu              |
| preset                          | thiết lập sẵn                    |
| options / settings              | tùy chọn / cài đặt               |
| tools / editor / overview       | công cụ / trình chỉnh sửa / tổng quan |
| generate / regenerate           | tạo / tạo lại                    |
| lock / unlock                   | khóa / mở khóa                   |
| undo / redo                     | hoàn tác / làm lại               |
| toggle (a layer)                | bật / tắt                        |
| save / load                     | lưu / mở                         |
| download / upload               | tải xuống / tải lên              |
| export / import                 | xuất / nhập                      |
| icon / icon set                 | biểu tượng / bộ biểu tượng       |
| custom icon / icon library      | biểu tượng tùy chỉnh / thư viện biểu tượng |
| glyph                           | glyph                            |
| brush                           | cọ                               |
| opacity / stroke / fill         | độ mờ đục / nét / tô màu         |
| scale bar / compass rose        | thanh tỷ lệ / la bàn             |
| Azgaar Assistant                | Trợ lý Azgaar                    |
| chat / proposal / tier          | trò chuyện / đề xuất / cấp       |
| guest / member / key            | khách / thành viên / khóa        |
| provider                        | nhà cung cấp                     |
| view-only                       | chỉ xem                          |

## Climate

| English          | Translation              |
| ---------------- | ------------------------ |
| Climate Editor   | Trình chỉnh sửa khí hậu  |
| World Editor     | Trình chỉnh sửa thế giới |
| prevailing winds | Gió thịnh hành           |
| monsoon          | Gió mùa                  |
| gyre             | Hoàn lưu                 |
| anomaly          | Dị thường                |
| wind force       | Cấp gió                  |
