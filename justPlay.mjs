// --------------- Helpers that build all of the responses -----------------------

function say( output, sessionAttributes )
{
    return {
        version: '1.0',
        sessionAttributes: sessionAttributes || {},
        response: {
            outputSpeech: {
                type: 'PlainText',
                text: output,
            },
            shouldEndSession: !sessionAttributes
        }
    };
}

function ask( output, repromptText, sessionAttributes )
{
    return {
        version: '1.0',
        sessionAttributes: sessionAttributes || {},
        response: {
            outputSpeech: {
                type: 'PlainText',
                text: output,
            },
            reprompt: {
                outputSpeech: {
                    type: 'PlainText',
                    text: repromptText,
                },
            },
            shouldEndSession: false
        }
    };
}

function mkResponse( sessionAttributes )
{
    return {
        version: '1.0',
        sessionAttributes: sessionAttributes || {},
        response: {
            outputSpeech: {},
            card: {},
            reprompt: {},
            directives: [],
            shouldEndSession: true
          }
    };
}

function stop( rsp )
{
    if ( !rsp )
        rsp = mkResponse();
    else if ( !rsp.response.directives )
        rsp.response.directives = [];

    rsp.response.directives.push(
        {
          type: "AudioPlayer.ClearQueue",
          clearBehavior : "CLEAR_ALL"
        } );
    return rsp;
}

function play( url, token, rsp )
{
    if ( !rsp )
        rsp = mkResponse();
    else if ( !rsp.response.directives )
        rsp.response.directives = [];

    rsp.response.directives.push(
        {
            type: "AudioPlayer.Play",
            playBehavior: "REPLACE_ALL",
            audioItem: {
              stream: {
                token,
                url,
                offsetInMilliseconds: 0
              }
            }
        } );
    return rsp;
}


// --------------- Main handler -----------------------
export const handler = async ( event ) => {
    try
    {
        switch ( event.request.type )
        {
            case 'LaunchRequest':
                return play( process.env.URL, process.env.TOKEN, say( process.env.SAY ) );

            case 'IntentRequest':
                switch ( event.request.intent.name )
                {
                    case 'AMAZON.ResumeIntent':
                        return play( process.env.URL, process.env.TOKEN, say( process.env.SAY ) );

                    case 'AMAZON.HelpIntent':
                        return say( 'Ich kann ' + process.env.SAY + " wiedergeben", {} );

                    case 'AMAZON.PauseIntent':
                    case 'AMAZON.StopIntent': // stopp, hör endlich auf, aufhören
                    case 'AMAZON.CancelIntent': // abbrechen
                        return stop( say( 'Okay' ) );

                    case 'AMAZON.NavigateHomeIntent':
                        return;

                    default:
                        return say( `Die Absicht ${event.request.intent.name} kenne ich leider nicht.` );
                }

            case 'AudioPlayer.PlaybackStarted':
            case 'SessionEndedRequest':
                return;

            default:
                console.log( `Unexpected request.type=${event.request.type}`, event.request );
                return say( `Den Anfrage Typ ${event.request.type} kenne ich leider nicht.` );
        }
    } catch (err) {
        console.log(err.stack || err);
        throw err;
    }
};
