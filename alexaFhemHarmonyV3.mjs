import https from 'https';

const FHEM_BASE = process.env.FHEM_BASE || '/fhem/?XHR=1&cmd=';
const FHEM_HOST = process.env.FHEM_HOST;
const FHEM_PORT = process.env.FHEM_PORT || 443;
const FHEM_USER = process.env.FHEM_USER || 'alexa';
const FHEM_PASS = process.env.FHEM_PASS;

// ------------------------------------------------- connection to home

function Request( event )
{
	this.event = event;
	this._response =
	{
		header:
		{
			namespace: event.directive.header.namespace,
			name: event.directive.header.name + ".Response",
			payloadVersion: "3",
			messageId: generateUuid()
		},
		payload: {}
	};
	if ( event.directive.header.correlationToken )
		this._response.header.correlationToken = event.directive.header.correlationToken;

	this.send = ( context ) =>
	{
		console.log( this._response );
		if ( context )
			console.log( context );
		return context ? { context, event: this._response }
		                              : { event: this._response };
	};

	this.respond = ( context ) =>
	{
		if ( this.event.directive.endpoint )
			this._response.endpoint = { endpointId: this.event.directive.endpoint.endpointId };
		return this.send( context );
	};

	this.errorResponse = ( type, message ) =>
	{
		this._response.payload = { type, message };
		return this.respond();
	};

	this.fhemReq = ( cmd ) =>
	{
		return new Promise( ( resolve, reject ) =>
		{
			console.log( "fhemReq: " + FHEM_BASE + cmd );
			https.get(
					{
						hostname: FHEM_HOST,
						port:     FHEM_PORT,
						path:     FHEM_BASE + encodeURIComponent( cmd ),
						//rejectUnauthorized: false,
						headers:  { accept: '*/*' },
						auth:     FHEM_USER + ':' + FHEM_PASS
					},
					( response ) =>
					{
						let str = '';
						response.on( 'data', ( chunk ) => { str += chunk.toString('utf-8'); });
						response.on( 'end', () =>
								{
									console.log( "fhem: " + ( str || 'no answere' ) );
									try {
										resolve( str ? ( response.headers['content-type'] == 'application/json; charset=utf-8' ? JSON.parse( str ) : str )
										                 : { } );
									} catch ( e ) {
										reject( { type: 'INTERNAL_ERROR', message: 'JSON parse error ' + e } );
									}
								} );
						response.on( 'error', ( e ) => { reject( { type: 'BRIDGE_UNREACHABLE', message: 'Kommunikationsfehler ' + e } ); } );
					}
				).on( 'error', ( e ) => { reject( { type: 'INTERNAL_ERROR', message: 'HTTPS error ' + e } ); } ).end();
		} );
	};
}


// --------------- Functions that control the skill's behaviour -----------------------

/**
 * Alexa.Discovery::Discover
 */
async function handleDiscovery( request )
{
	if ( request.event.directive.header.name != 'Discover' )
		return request.errorResponse( 'INVALID_DIRECTIVE', 'Only Discover in namespace Alexa.Discovery is supported' );

	try {
		const result = await request.fhemReq( 'jsonlist2 EchoCap=harmony EchoDesc' );
		if ( !result || ! result.Results || !result.Results.length )
			return request.errorResponse( "BRIDGE_UNREACHABLE", "Keine Antwort vom Server" );
		let devices = [];
		let getScenes = '';
		for ( let dev of result.Results )
		{
			devices.push( { name: dev.Name, desc: dev.Attributes.EchoDesc } );
			getScenes += ',' + dev.Name;
		}

		const scenesResult = await request.fhemReq( 'get ' + getScenes.substr(1) + ' activities' );
		let endpoints = request._response.payload.endpoints = [];
		let scenes = scenesResult.split(/\n/);
		let i = 0; // device counter
		for ( let sceneStr of scenes )
		{
			let scene = sceneStr.match( /^(-?\d+)\t([^ ]+)/ );
			if ( !scene || !scene[2] )
			{
				console.log( "Format error", sceneStr );
				continue;
			}
			if ( scene[1] == '-1' )
			{
				if ( ++i >= devices.length )
					break;
				continue;
			}
			let name = scene[2];
			endpoints.push(
			{
				endpointId: 'hs' + scene[1],
				friendlyName: name,
				description: name + " " + devices[i].desc,
				manufacturerName: 'FHEM harmony',
				displayCategories: [ "ACTIVITY_TRIGGER" ],
				cookie: { dev: devices[i].name, scene: scene[1] },
				capabilities: [ {
					  type: "AlexaInterface",
					  interface: "Alexa.SceneController",
					  version : "3",
					  supportsDeactivation : true,
					  proactivelyReported : false
				} ],
			} );
		}
		return request.send();
	} catch ( e ) {
		return request.errorResponse( e?.type || 'INTERNAL_ERROR', e?.message || 'HTTPS error ' + e );
	}
}


/**
 * Alexa.SceneController::*
 */
async function controlRequest( request )
{
	let dev = request.event.directive.endpoint.cookie.dev;
	if ( !dev )
		throw ( 'no device in cookies' );
	let targetState = request.event.directive.header.name == 'Activate';
	try {
		await request.fhemReq( 'set ' + dev + ( targetState ? ' activity ' + request.event.directive.endpoint.cookie.scene
		                                              : ' off' ) );
		request._response.header.name = targetState ? 'ActivationStarted' : 'DeactivationStarted';
		request._response.payload = {
			cause: { type: 'VOICE_INTERACTION' },
			timestamp: new Date()
		};
		return request.send( {} ); // send with context
	} catch ( e ) {
		return request.errorResponse( e?.type || 'INTERNAL_ERROR', e?.message || 'HTTPS error ' + e );
	}
}

// --------------- Main handler -----------------------
export const handler = async ( event ) => {
	let request;
	try
	{
		request = new Request( event );

		console.log(event.directive);

		switch ( event.directive.header.namespace )
		{
			case 'Alexa.Discovery': return await handleDiscovery( request );

			case 'Alexa':
				switch ( event.directive.header.name )
				{
					case 'ReportState':
						request._response.header.name = "StateReport";
						return request.respond( { } );
				}
				return request.errorResponse( 'INVALID_DIRECTIVE', 'ReportState expected' );

			case 'Alexa.SceneController':
				return await controlRequest( request );

			default:
				return request.errorResponse( 'INVALID_DIRECTIVE',
				                              'Not supported: ' + event.directive.header.namespace
									  + '::' + event.directive.header.name );
		}
	} catch (err)
	{
		console.log(err.stack || err);
		return request.errorResponse( 'INTERNAL_ERROR', 'Exception: ' + err );
	}
};

function generateUuid()
{
	var totalCharacters = 39; // length of number hash; in this case 0-39 = 40 characters
	var txtUuid = "";
	do {
		var point = Math.floor(Math.random() * 10);
		if (txtUuid.length === 0 && point === 0) {
			do {
				point = Math.floor(Math.random() * 10);
			} while (point === 0);
		}
		txtUuid = txtUuid + point;
	} while ((txtUuid.length - 1) < totalCharacters);
	return txtUuid;
}
