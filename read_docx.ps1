Add-Type -AssemblyName System.IO.Compression.FileSystem

$zipPath = "c:\Users\aquam\OneDrive\Desktop\IntAI\stealth_meeting_assistant_plan.docx"
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
$entry = $zip.GetEntry("word/document.xml")
$stream = $entry.Open()
$reader = [System.IO.StreamReader]::new($stream)
$xml = $reader.ReadToEnd()
$reader.Close()
$stream.Close()
$zip.Dispose()

$xmlDoc = [xml]$xml
$nodes = $xmlDoc.SelectNodes("//*[local-name()='p']")
$result = ""

foreach ($node in $nodes) {
    if ($node) {
        $tNodes = $node.SelectNodes(".//*[local-name()='t']")
        $line = ""
        foreach ($t in $tNodes) {
             $line += $t.InnerText
        }
        if ($line) {
             $result += $line + "`r`n"
        }
    }
}

Write-Output $result
