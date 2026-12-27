param([string]$u = "https://krikbuzz-live-f6dh.onrender.com")

function Code($method, $path, $body, $token) {
  $p = @{ Method = $method; Uri = "$u$path"; UseBasicParsing = $true }
  if ($body)  { $p.Body = $body; $p.ContentType = "application/json" }
  if ($token) { $p.Headers = @{ Authorization = "Bearer $token" } }
  try { [int](Invoke-WebRequest @p).StatusCode } catch { [int]$_.Exception.Response.StatusCode.value__ }
}

$email = "check$(Get-Random)@example.com"
$body = @{ email = $email; password = "Passw0rd123"; name = "Check" } | ConvertTo-Json

"health ok:        $((Invoke-RestMethod "$u/api/health").status -eq 'ok')"
"signup 201:       $((Code POST /api/auth/signup $body) -eq 201)"
"duplicate 409:    $((Code POST /api/auth/signup $body) -eq 409)"
$login = Invoke-RestMethod -Method Post "$u/api/auth/login" -Body $body -ContentType "application/json"
"login is fan:     $($login.user.role -eq 'fan')"
"no token 401:     $((Code POST /api/matches/demo/simulate) -eq 401)"
"fan blocked 403:  $((Code POST /api/matches/demo/simulate $null $login.token) -eq 403)"
"bad since 400:    $((Code GET '/api/matches/demo/balls?since=abc') -eq 400)"
"demo listed:      $([bool]((Invoke-RestMethod "$u/api/matches") | Where-Object id -eq 'demo'))"

$b = (Invoke-RestMethod "$u/api/matches/demo/balls?since=0").balls
$recent = $b | Select-Object -Last 100
$bugs = 0
$recent | Group-Object round, innings | ForEach-Object {
  $out = @{}
  foreach ($x in $_.Group) {
    if ($out.ContainsKey($x.batter)) { $bugs++ }
    if ($x.wicket) { $out[$x.batter] = 1 }
  }
}
"batter bugs 0:    $($bugs -eq 0)"
"no ball zero:     $(@($recent | Where-Object ball -eq 0).Count -eq 0)"

Start-Sleep 10
$new = (Invoke-RestMethod "$u/api/matches/demo/balls?since=$($b[-1].seq)").balls
"simulator alive:  $(@($new).Count -ge 3)"
"chat read 200:    $((Code GET /api/matches/demo/chat) -eq 200)"
"chat no token 401: $((Code POST /api/matches/demo/chat) -eq 401)"
"fan hide 403:     $((Code POST /api/matches/demo/chat/1/hide $null $login.token) -eq 403)"
"fan mute 403:     $((Code POST /api/matches/demo/chat/mute $null $login.token) -eq 403)"
