import fitz, json, io
p = r"D:\课程\诊断学\资料\医学诊断学_复旦版习题集(OCR).pdf"
d = fitz.open(p)
pages=[{"page":i+1,"text":d[i].get_text()} for i in range(d.page_count)]
with io.open(r"D:\DsWork\诊断学习题联系\_build\exbook_pages.json","w",encoding="utf-8") as f:
    json.dump(pages,f,ensure_ascii=False)
print("pages dumped", len(pages))

p2 = r"D:\课程\诊断学\诊断学 (万学红, 卢雪峰) (z-library.sk, 1lib.sk, z-lib.sk).pdf"
d2 = fitz.open(p2)
t2=[{"page":i+1,"text":d2[i].get_text()} for i in range(d2.page_count)]
with io.open(r"D:\DsWork\诊断学习题联系\_build\textbook_pages.json","w",encoding="utf-8") as f:
    json.dump(t2,f,ensure_ascii=False)
print("tb pages dumped", len(t2))
