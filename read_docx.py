import sys
import zipfile
import xml.etree.ElementTree as ET

def read_docx(path):
    document = zipfile.ZipFile(path)
    xml_content = document.read('word/document.xml')
    tree = ET.XML(xml_content)
    text = []
    WORD_NAMESPACE = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
    for paragraph in tree.iter(WORD_NAMESPACE + 'p'):
        texts = [node.text for node in paragraph.iter(WORD_NAMESPACE + 't') if node.text]
        if texts:
            text.append("".join(texts))
    return '\n'.join(text)

try:
    print(read_docx('stealth_meeting_assistant_plan.docx'))
except Exception as e:
    print('Failed:', e)
