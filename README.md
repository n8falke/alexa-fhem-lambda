# alexa-FHEM-lambda
Lambda functions used for Amazon Alexa (smart home) connecting to FHEM server

## Tests
Run the tests (node:test, no dependencies) with:
```bash
node --test
```
Each Lambda source file has a matching `test-<name>.mjs` next to it.

# Functions
The .mjs files are each an Amazon AWS lambda function intended to communicate directly with the FHEM server, so no extra server nor FHEM module is needed.

# Connection between Amazon lambda and FHEM
For a secure connection use HTTPS in FHEM or use a forward proxy (like apache or nginx).

You need a hostname of your FHEM server (or router into the internet). You can use dyndns or similar service.

Your internet router needs a rule to expose your FHEM server on port 443 to the internet.

## Example apache configuration
Following example is from an ubuntu server.
Enable required modules (hope I remember all):
```bash
  a2enmod proxy
  a2enmod proxy_http
  a2enmod ssl
```
Declare in your `/etc/apache2/sites-available/default-ssl.conf`:
```ApacheConf
  <VirtualHost _default_:443>
                ...
                SSLEngine on
                ...
                <Location />
                        AuthType Basic
                        AuthName "Restricted area"
                        AuthBasicProvider file
                        AuthUserFile /etc/apache2/htpasswd
                        Require user otherUsers
                </Location>
                <Location /fhem/>
                        Require user alexa otherUsers
                </Location>
                ProxyPass /fhem http://127.0.0.1:8085/fhem
                ProxyPassReverse /fhem http://127.0.0.1:8085/fhem
                ...
  </VirtualHost>
```
With `htpasswd -c /etc/apache2/htpasswd alexa` you can set the password used later.

I use letsencrypt, so the ssl connection can be verified. In most cases you can use a package belonging to your system. Be sure to have a `letsencrypt renew` weekly or so in your crontab.

## Example FHEM configuration

Add to the `global` device (you can `list global` and click global on the third line in the FHEM web UI) to the attribute `userattr`: `EchoCap EchoCat EchoDesc EchoWord` space separated.

### switch
Add the attributes to your switch (or dummy device):
* EchoCap = power
* EchoWord = printer
* EchoDesc = power for printer
Determined by EchoCap but can be changed (currently Amazon ignores displayCategories [see API doc](https://developer.amazon.com/de/docs/device-apis/alexa-discovery.html#display-categories)):
* EchoCat = SWITCH | LIGHT | SPEAKER

### light with rgb and brightness control
Currently only some light devices are supported
Add the attributes to your rgb device:
* EchoCap = color power bri
* EchoWord = reading light
* EchoDesc = reading light in living room

### LightScene
* EchoCap = scene
* EchoDesc = light scene in living room

### harmony
Add the attributes to your harmony device:
* EchoCap = harmony
* EchoDesc = Harmony in living room

## create lambda function

You need an Amazon AWS account. It is free when you use only lambda functions and do not exceed a usage limit. For personal use the limit should not be any problem. Best to configure some alarms, to be sure.

There are many pages how to create an Amazon Alexa smart home lambda. Follow these and put in the source instead of the given.
The function targets the Node.js 24 runtime (`nodejs24.x`).

To connect to FHEM some configuration is required as environment variables (can be configured below the function source code):
* FHEM_HOST = your.dyndns.org
* FHEM_PASS = thePasswordYouChose
optional (if you've changed things in the configuration):
* FHEM_BASE = '/fhem/?XHR=1&cmd='
* FHEM_PORT = 443
* FHEM_USER = alexa
* TZ = Europe/Amsterdam

### Test
Test connectivity with:
```json
{
  "directive": {
    "header": {
      "namespace": "Alexa.Discovery",
      "name": "Discover",
      "payloadVersion": "3",
      "messageId": "abc-123-def-456"
    },
    "payload": {
      "scope": {
        "type": "BearerToken",
        "token": "access-token-from-skill"
      }
    }
  }
}
```

## create your Alexa smart home skill
You'll find good walkthroughs in the net how to set up an Alexa smart home skill. You need to set up an auth with Amazon before.

## justPlay.mjs
If you want to play an internet https-Stream (http is not supported by echo device) you can create a simple lambda function with justPlay.mjs and add the following env-vars:
* URL = 'https://your-site/stream.mp3'
* TOKEN = 'TokenForStream'
* SAY = 'Name of Stream'

Create an Alexa custom skill and activate audio interface. On start or continue of skill the stream will be played with echo.
